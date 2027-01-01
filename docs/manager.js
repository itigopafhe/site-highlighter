(() => {
  'use strict';

  const BRIDGE_CHANNEL = 'gn-sticky-bridge';
  const META_KEY = 'gn_meta_v1';
  const JUMP_KEY = 'gn_jump_intent';
  const SCHEMA_VERSION = 1;
  const PING_TIMEOUT_MS = 700;

  const DEFAULT_META = {
    schemaVersion: SCHEMA_VERSION,
    highlightPalette: [
      { id: 'hl-yellow', label: '黄', hex: '#FFE600', alpha: 0.38 },
      { id: 'hl-red', label: '赤', hex: '#FF4D4F', alpha: 0.32 },
      { id: 'hl-blue', label: '青', hex: '#2F9BFF', alpha: 0.30 },
      { id: 'hl-green', label: '緑', hex: '#2EC971', alpha: 0.32 }
    ],
    paperPalette: [
      { id: 'paper-cream', label: 'クリーム', bgHex: '#FFF9D6', lineHex: '#E8DCB0' },
      { id: 'paper-blue', label: 'ペールブルー', bgHex: '#EAF4FF', lineHex: '#C8DDF5' },
      { id: 'paper-pink', label: 'ペールピンク', bgHex: '#FCECF2', lineHex: '#E9CAD6' },
      { id: 'paper-white', label: 'ホワイト', bgHex: '#FFFFFF', lineHex: '#E2E8F0' }
    ],
    settings: {
      defaultHighlightColorId: 'hl-yellow',
      defaultPaperColorId: 'paper-cream',
      defaultPattern: 'grid',
      defaultFingerDraw: true,
      penAutoHighlight: true,
      defaultPenColor: '#1E293B',
      defaultPenWidth: 2.5,
      defaultTextSize: 'md',
      defaultTextFont: 'sans',
      defaultTextColor: '#1F2937',
      textQuickColors: ['#DC2626', '#2563EB', '#1F2937'],
      penQuickColors: ['#1F2937', '#DC2626', '#2563EB'],
      textColorPresets: [
        '#1F2937', '#5F6368', '#9AA0A6', '#C6C9CE', '#7B1FA2',
        '#DC2626', '#F25C54', '#F4978E', '#F29900', '#2563EB',
        '#0D47A1', '#0B8043', '#7CB342', '#CA8A04', '#795548'
      ],
      penColorPresets: [
        '#1F2937', '#5F6368', '#9AA0A6', '#C6C9CE', '#7B1FA2',
        '#DC2626', '#F25C54', '#F4978E', '#F29900', '#2563EB',
        '#0D47A1', '#0B8043', '#7CB342', '#CA8A04', '#795548'
      ]
    },
    pages: {},
    updatedAt: new Date().toISOString()
  };

  const TEXT_SIZES = [
    { id: 'sm', label: '小', px: 12 },
    { id: 'md', label: '中', px: 14 },
    { id: 'lg', label: '大', px: 18 }
  ];

  const TEXT_FONTS = [
    { id: 'sans', label: 'ゴシック', css: '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Yu Gothic", sans-serif' },
    { id: 'serif', label: '明朝', css: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif' },
    { id: 'round', label: '丸ゴシック', css: '"Hiragino Maru Gothic ProN", "Yu Gothic", "Rounded Mplus 1c", sans-serif' },
    { id: 'mono', label: '等幅', css: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }
  ];

  function isValidHexColor(val) {
    return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
  }

  function normalizeHexColor(val, fallback = '#1F2937') {
    if (typeof val !== 'string') return fallback;
    const t = val.trim();
    const h = t.startsWith('#') ? t : '#' + t;
    return /^#[0-9a-fA-F]{6}$/.test(h) ? h.toUpperCase() : fallback;
  }

  function getTextSizePx(sizeId) {
    const f = TEXT_SIZES.find((s) => s.id === sizeId);
    if (f) return f.px;
    const n = Number(sizeId);
    return Number.isFinite(n) && n >= 11 && n <= 24 ? n : 14;
  }

  function getTextFontCss(fontId) {
    const f = TEXT_FONTS.find((x) => x.id === fontId);
    return f ? f.css : TEXT_FONTS[0].css;
  }

  function parseInlineStyleAttrs(attrStr) {
    const res = {};
    for (const part of String(attrStr || '').split(',')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k === 'c' && isValidHexColor(v)) res.c = v.toUpperCase();
      else if (k === 's' && TEXT_SIZES.some((sz) => sz.id === v)) res.s = v;
      else if (k === 'f' && TEXT_FONTS.some((fn) => fn.id === v)) res.f = v;
    }
    return res;
  }

  function stripInlineStyleSyntax(bodyText) {
    if (!bodyText || typeof bodyText !== 'string') return '';
    return bodyText.replace(/\{style:[a-zA-Z0-9#,=_-]+\|([^{}]+)\}/g, '$1');
  }

  const FILTERS = [
    { id: 'all', label: 'すべて' },
    { id: 'marker', label: 'マーカー' },
    { id: 'sticky', label: '付箋' },
    { id: 'handwriting', label: '手書き' }
  ];

  const state = {
    connected: false,
    bridgeInfo: null,
    meta: null,
    selectedTag: '',
    sortBy: 'updated',
    selectedUrlHash: null,
    selectedPage: null,
    detailFilters: [],
    searchQuery: '',
    searchFilters: [],
    allPagesCache: null,
    lastSearchHits: [],
    lastSearchCountsByHash: new Map(),
    pendingImportData: null,
    editingAnnId: null,
    confirmDeleteAnnId: null,
    confirmDeletePage: false
  };

  const pendingRequests = new Map();
  let reqSeq = 0;

  // =========================================================
  // 共通ユーティリティ
  // =========================================================
  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function genId(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  function normalizeSearchText(text) {
    return String(text || '').normalize('NFKC').toLowerCase();
  }

  function splitSearchTerms(query) {
    return normalizeSearchText(query)
      .split(/[\s\u3000]+/)
      .filter(Boolean);
  }

  function isSearchActive() {
    return splitSearchTerms(state.searchQuery).length > 0 || state.searchFilters.length > 0;
  }

  function noteHasHandwriting(note) {
    return Boolean(
      note &&
        note.handwriting &&
        Array.isArray(note.handwriting.strokes) &&
        note.handwriting.strokes.length > 0
    );
  }

  function isMarkerAnn(ann) {
    return Boolean(ann && ann.targetType === 'range' && ann.colorId);
  }

  function matchesSingleFilter(ann, filterId) {
    if (filterId === 'marker') return isMarkerAnn(ann);
    if (filterId === 'sticky') return Boolean(ann && ann.note);
    if (filterId === 'handwriting') return noteHasHandwriting(ann && ann.note);
    return true;
  }

  function matchesFilters(ann, filterIds) {
    if (!Array.isArray(filterIds) || filterIds.length === 0) return true;
    return filterIds.some((id) => matchesSingleFilter(ann, id));
  }

  function toggleFilterSelection(currentIds, clickedId) {
    if (clickedId === 'all') return [];
    const next = new Set(Array.isArray(currentIds) ? currentIds : []);
    if (next.has(clickedId)) {
      next.delete(clickedId);
    } else {
      next.add(clickedId);
    }
    return Array.from(next);
  }

  function formatDateShort(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return yyyy + '/' + mm + '/' + dd;
  }

  function getDomain(url) {
    if (!url) return '';
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  }

  function isNewerIso(a, b) {
    return (Date.parse(a || '') || 0) > (Date.parse(b || '') || 0);
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('mgr-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function getHighlightColor(colorId) {
    const list = (state.meta && state.meta.highlightPalette) || DEFAULT_META.highlightPalette;
    return list.find((c) => c.id === colorId) || list[0] || DEFAULT_META.highlightPalette[0];
  }

  function getPaperColor(paperId) {
    const list = (state.meta && state.meta.paperPalette) || DEFAULT_META.paperPalette;
    return list.find((p) => p.id === paperId) || list[0] || DEFAULT_META.paperPalette[0];
  }

  function safeHttpUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    try {
      const u = new URL(raw);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
    } catch {
      return '';
    }
  }

  // =========================================================
  // postMessage ブリッジクライアント ＋ localStorage フォールバック
  // =========================================================
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.origin !== location.origin) return;
    const msg = event.data;
    if (
      !msg ||
      typeof msg !== 'object' ||
      msg.channel !== BRIDGE_CHANNEL ||
      msg.direction !== 'response' ||
      typeof msg.requestId !== 'string'
    ) {
      return;
    }
    const entry = pendingRequests.get(msg.requestId);
    if (!entry) return;
    pendingRequests.delete(msg.requestId);
    clearTimeout(entry.timer);
    if (msg.ok) {
      entry.resolve(msg.payload);
    } else {
      entry.reject(new Error(msg.error || 'ブリッジエラー'));
    }
  });

  function sendBridgeRequest(type, payload, timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
      const requestId = 'req_' + ++reqSeq + '_' + Date.now();
      const timer = setTimeout(() => {
        pendingRequests.delete(requestId);
        reject(new Error('timeout'));
      }, timeoutMs);
      pendingRequests.set(requestId, { resolve, reject, timer });
      window.postMessage(
        {
          channel: BRIDGE_CHANNEL,
          direction: 'request',
          requestId,
          type,
          payload: payload || {}
        },
        location.origin
      );
    });
  }

  // localStorage フォールバック層
  function lsGet(key, fallback) {
    try {
      const raw = localStorage.getItem('__gn_' + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function lsSet(key, val) {
    localStorage.setItem('__gn_' + key, JSON.stringify(val));
  }

  function lsRemove(key) {
    localStorage.removeItem('__gn_' + key);
  }

  function lsListKeys() {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('__gn_')) keys.push(k.slice(5));
    }
    return keys;
  }

  function lsLoadMeta() {
    const saved = lsGet(META_KEY, null);
    if (!saved || typeof saved !== 'object') {
      const fresh = deepClone(DEFAULT_META);
      lsSet(META_KEY, fresh);
      return fresh;
    }
    return {
      ...deepClone(DEFAULT_META),
      ...saved,
      settings: { ...DEFAULT_META.settings, ...(saved.settings || {}) },
      highlightPalette: Array.isArray(saved.highlightPalette)
        ? saved.highlightPalette
        : deepClone(DEFAULT_META.highlightPalette),
      paperPalette: Array.isArray(saved.paperPalette)
        ? saved.paperPalette
        : deepClone(DEFAULT_META.paperPalette),
      pages: saved.pages && typeof saved.pages === 'object' ? saved.pages : {}
    };
  }

  function lsSaveMeta(nextMeta) {
    const safe = {
      ...deepClone(DEFAULT_META),
      ...(nextMeta || {}),
      schemaVersion: SCHEMA_VERSION,
      pages: (nextMeta && nextMeta.pages) || {},
      updatedAt: new Date().toISOString()
    };
    lsSet(META_KEY, safe);
    return safe;
  }

  function lsRebuildMeta(baseMeta) {
    const meta = baseMeta ? deepClone(baseMeta) : lsLoadMeta();
    const prevPages = meta.pages || {};
    const nextPages = {};
    for (const key of lsListKeys()) {
      if (!key.startsWith('gn_page_')) continue;
      const urlHash = key.slice('gn_page_'.length);
      const pageData = lsGet(key, null);
      if (!pageData || !Array.isArray(pageData.annotations)) continue;
      if (pageData.annotations.length === 0 && !pageData.pageNote) continue;
      const prevEntry = prevPages[urlHash] || {};
      let latest = prevEntry.updatedAt || '';
      for (const ann of pageData.annotations) {
        if (ann && ann.updatedAt && isNewerIso(ann.updatedAt, latest)) latest = ann.updatedAt;
      }
      nextPages[urlHash] = {
        url: pageData.url || prevEntry.url || '',
        title: pageData.title || prevEntry.title || pageData.url || urlHash,
        tags: Array.isArray(prevEntry.tags) ? prevEntry.tags : [],
        annotationCount: pageData.annotations.length,
        hasHandwriting: pageData.annotations.some((a) => noteHasHandwriting(a.note)),
        updatedAt: latest || new Date().toISOString()
      };
    }
    meta.pages = nextPages;
    meta.updatedAt = new Date().toISOString();
    lsSet(META_KEY, meta);
    return meta;
  }

  const api = {
    async ping() {
      const waits = [0, 250, 500, 900];
      for (const delay of waits) {
        if (delay > 0) {
          await new Promise((r) => setTimeout(r, delay));
        }
        try {
          const info = await sendBridgeRequest('PING', {}, PING_TIMEOUT_MS);
          state.connected = true;
          state.bridgeInfo = info;
          return true;
        } catch {
          // Userscript は @run-at document-idle のため起動待ちして再試行
        }
      }
      state.connected = false;
      state.bridgeInfo = null;
      return false;
    },
    async getMeta() {
      if (state.connected) return await sendBridgeRequest('GET_META');
      return lsLoadMeta();
    },
    async saveMeta(meta) {
      if (state.connected) return await sendBridgeRequest('SAVE_META', { meta });
      return lsSaveMeta(meta);
    },
    async getPage(urlHash) {
      if (state.connected) return await sendBridgeRequest('GET_PAGE', { urlHash });
      return lsGet('gn_page_' + urlHash, null);
    },
    async savePage(pageData) {
      if (state.connected) {
        return await sendBridgeRequest('SAVE_PAGE', { pageData });
      }
      lsSet('gn_page_' + pageData.urlHash, pageData);
      const meta = lsLoadMeta();
      if (pageData.annotations.length === 0 && !pageData.pageNote) {
        delete meta.pages[pageData.urlHash];
      } else {
        const prevTags = (meta.pages[pageData.urlHash] && meta.pages[pageData.urlHash].tags) || [];
        meta.pages[pageData.urlHash] = {
          url: pageData.url || '',
          title: pageData.title || pageData.url || pageData.urlHash,
          tags: prevTags,
          annotationCount: pageData.annotations.length,
          hasHandwriting: pageData.annotations.some((a) => noteHasHandwriting(a.note)),
          updatedAt: new Date().toISOString()
        };
      }
      lsSaveMeta(meta);
      return { pageData, meta };
    },
    async deletePage(urlHash) {
      if (state.connected) return await sendBridgeRequest('DELETE_PAGE', { urlHash });
      lsRemove('gn_page_' + urlHash);
      const meta = lsLoadMeta();
      delete meta.pages[urlHash];
      lsSaveMeta(meta);
      return { meta };
    },
    async exportAll() {
      if (state.connected) return await sendBridgeRequest('EXPORT_ALL');
      const meta = lsLoadMeta();
      const pages = {};
      for (const key of lsListKeys()) {
        if (!key.startsWith('gn_page_')) continue;
        const hash = key.slice('gn_page_'.length);
        const pd = lsGet(key, null);
        if (pd && typeof pd === 'object') pages[hash] = pd;
      }
      return {
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        meta,
        pages
      };
    },
    async importAll(backup, mode) {
      if (state.connected) {
        return await sendBridgeRequest('IMPORT_ALL', { backup, mode });
      }
      if (!backup || !backup.pages || typeof backup.pages !== 'object') {
        throw new Error('バックアップJSONの形式が不正です');
      }
      if (mode === 'overwrite') {
        for (const k of lsListKeys()) {
          if (k.startsWith('gn_page_')) lsRemove(k);
        }
        const m = lsSaveMeta(backup.meta || deepClone(DEFAULT_META));
        for (const [hash, pd] of Object.entries(backup.pages)) {
          if (pd && Array.isArray(pd.annotations)) {
            lsSet('gn_page_' + hash, { ...pd, urlHash: hash });
          }
        }
        lsRebuildMeta(m);
        return { mode: 'overwrite', pageCount: Object.keys(backup.pages).length };
      }
      const curMeta = lsLoadMeta();
      let count = 0;
      for (const [hash, inPage] of Object.entries(backup.pages)) {
        if (!inPage || !Array.isArray(inPage.annotations)) continue;
        const ex = lsGet('gn_page_' + hash, null);
        if (!ex) {
          lsSet('gn_page_' + hash, { ...inPage, urlHash: hash });
        } else {
          const map = new Map();
          for (const a of ex.annotations) if (a && a.id) map.set(a.id, a);
          for (const a of inPage.annotations) {
            if (!a || !a.id) continue;
            const c = map.get(a.id);
            if (!c || isNewerIso(a.updatedAt, c.updatedAt)) map.set(a.id, a);
          }
          ex.annotations = Array.from(map.values());
          lsSet('gn_page_' + hash, ex);
        }
        count++;
      }
      lsRebuildMeta(curMeta);
      return { mode: 'merge', pageCount: count };
    },
    async rebuildMeta() {
      if (state.connected) return await sendBridgeRequest('REBUILD_META');
      return lsRebuildMeta();
    },
    async setJumpIntent(targetUrlHash, annotationId) {
      const payload = { targetUrlHash, annotationId };
      if (state.connected) return await sendBridgeRequest('SET_JUMP_INTENT', payload);
      lsSet(JUMP_KEY, { ...payload, createdAt: Date.now() });
      return payload;
    }
  };

  // =========================================================
  // 共通描画ヘルパー（XSS対策：すべてDOM API / textContent）
  // =========================================================
  function createFilterSeg(activeIds, onToggle) {
    const selected = Array.isArray(activeIds) ? activeIds : [];
    const seg = document.createElement('div');
    seg.className = 'mgr-seg';
    for (const f of FILTERS) {
      const isAct = f.id === 'all' ? selected.length === 0 : selected.includes(f.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mgr-seg-btn' + (isAct ? ' active' : '');
      btn.textContent = f.label;
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      btn.addEventListener('click', () => onToggle(f.id));
      seg.appendChild(btn);
    }
    return seg;
  }

  function createTypePills(ann) {
    const wrap = document.createElement('div');
    wrap.className = 'mgr-ann-meta';
    const isMarker = isMarkerAnn(ann);
    const hasNote = Boolean(ann.note);
    const hasHw = noteHasHandwriting(ann.note);

    if (isMarker) {
      const col = getHighlightColor(ann.colorId);
      const dot = document.createElement('span');
      dot.className = 'mgr-color-dot';
      dot.style.backgroundColor = col.hex;
      dot.title = col.label;
      wrap.appendChild(dot);

      const mPill = document.createElement('span');
      mPill.className = 'mgr-type-pill marker';
      mPill.textContent = 'マーカー';
      wrap.appendChild(mPill);

      if (hasNote) {
        const sPill = document.createElement('span');
        sPill.className = 'mgr-type-pill sticky';
        sPill.textContent = '付箋';
        wrap.appendChild(sPill);
      }
    } else {
      const bPill = document.createElement('span');
      bPill.className = 'mgr-type-pill block';
      bPill.textContent = '付箋のみ';
      wrap.appendChild(bPill);
    }

    if (hasHw) {
      const hPill = document.createElement('span');
      hPill.className = 'mgr-type-pill hw';
      hPill.textContent = '手書き';
      wrap.appendChild(hPill);
    }

    if (ann.updatedAt) {
      const dt = document.createElement('span');
      dt.className = 'mgr-muted-sm';
      dt.textContent = formatDateShort(ann.updatedAt);
      wrap.appendChild(dt);
    }
    return wrap;
  }

  function applyPaperPattern(el, paper, pattern) {
    el.style.backgroundColor = paper.bgHex || '#FFF9D6';
    const line = paper.lineHex || '#E8DCB0';
    if (pattern === 'grid') {
      el.style.backgroundImage =
        'linear-gradient(' +
        line +
        ' 1px, transparent 1px), linear-gradient(90deg, ' +
        line +
        ' 1px, transparent 1px)';
      el.style.backgroundSize = '12px 12px';
    } else if (pattern === 'dot') {
      el.style.backgroundImage = 'radial-gradient(' + line + ' 1.1px, transparent 1.1px)';
      el.style.backgroundSize = '12px 12px';
    } else if (pattern === 'ruled') {
      el.style.backgroundImage = 'linear-gradient(' + line + ' 1px, transparent 1px)';
      el.style.backgroundSize = '100% 14px';
    } else {
      el.style.backgroundImage = 'none';
    }
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function strokePointsToPathD(pts) {
    if (!Array.isArray(pts) || pts.length === 0) return '';
    // フラット配列 [x0, y0, x1, y1, ...]（src/handwriting.js 準拠）
    if (typeof pts[0] === 'number') {
      if (pts.length < 2) return '';
      if (pts.length === 2) {
        const x = Number(pts[0] || 0).toFixed(1);
        const y = Number(pts[1] || 0).toFixed(1);
        return 'M' + x + ',' + y + ' L' + x + ',' + y;
      }
      const parts = [];
      for (let i = 0; i + 1 < pts.length; i += 2) {
        parts.push((i === 0 ? 'M' : 'L') + Number(pts[i] || 0).toFixed(1) + ',' + Number(pts[i + 1] || 0).toFixed(1));
      }
      return parts.join(' ');
    }
    // 互換オブジェクト配列 [{x, y}, ...]
    return pts
      .map((p, i) => (i === 0 ? 'M' : 'L') + Number(p.x || 0).toFixed(1) + ',' + Number(p.y || 0).toFixed(1))
      .join(' ');
  }

  function createStrokePathEl(stroke) {
    const d = strokePointsToPathD(stroke && stroke.points);
    if (!d) return null;
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', stroke.color || '#1E293B');
    path.setAttribute('stroke-width', String(stroke.width || 2.5));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    const opacity =
      typeof stroke.opacity === 'number'
        ? stroke.opacity
        : stroke.tool === 'marker' || stroke.tool === 'highlighter'
          ? 0.42
          : 1.0;
    path.setAttribute('stroke-opacity', String(opacity));
    return path;
  }

  function createHandwritingThumbnail(note, onClick) {
    const thumb = document.createElement('div');
    thumb.className = 'mgr-hw-thumb';
    thumb.title = 'タップして拡大・編集';
    const paper = getPaperColor(note && note.paperColorId);
    const pattern = (note && note.pattern) || 'grid';
    applyPaperPattern(thumb, paper, pattern);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 500 500');

    const strokes = (note && note.handwriting && note.handwriting.strokes) || [];
    for (const stroke of strokes) {
      const path = createStrokePathEl(stroke);
      if (path) svg.appendChild(path);
    }

    thumb.appendChild(svg);
    if (onClick) {
      thumb.addEventListener('click', onClick);
    }
    return thumb;
  }

  // 手書き拡大・編集モーダル状態
  const hwEditor = {
    pageData: null,
    ann: null,
    strokes: [],
    undoStack: [],
    redoStack: [],
    tool: 'pen',
    color: '#1F2937',
    width: 4,
    activeColorSlot: 0,
    colorOverlayMode: null,
    isDown: false,
    activeStroke: null,
    activePathEl: null
  };

  const MGR_MATRIX_HUES = [null, 0, 22, 42, 60, 105, 145, 185, 212, 240, 275, 320];
  const MGR_MATRIX_LIGHTS = [18, 30, 42, 52, 62, 74, 85];

  function mgrHslToHex(h, s, l) {
    const sn = s / 100;
    const ln = l / 100;
    const k = (n) => (n + h / 30) % 12;
    const a = sn * Math.min(ln, 1 - ln);
    const f = (n) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return '#' + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function isDarkHex(hex) {
    const c = normalizeHexColor(hex, '#1F2937').slice(1);
    return 0.299 * parseInt(c.slice(0, 2), 16) + 0.587 * parseInt(c.slice(2, 4), 16) + 0.114 * parseInt(c.slice(4, 6), 16) < 150;
  }

  function getMgrPenQuickColors() {
    const arr = state.meta && state.meta.settings && state.meta.settings.penQuickColors;
    return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_META.settings.penQuickColors];
  }

  function getMgrPenColorPresets() {
    const arr = state.meta && state.meta.settings && state.meta.settings.penColorPresets;
    return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_META.settings.penColorPresets];
  }

  function closeMgrColorOverlay() {
    hwEditor.colorOverlayMode = null;
    const el = document.getElementById('hw-color-overlay');
    if (el) {
      el.classList.add('hidden');
      el.textContent = '';
    }
  }

  function openMgrColorPresets() {
    const el = document.getElementById('hw-color-overlay');
    if (!el) return;
    hwEditor.colorOverlayMode = 'presets';
    el.textContent = '';
    const quick = getMgrPenQuickColors();
    const presets = getMgrPenColorPresets();
    const activeHex = normalizeHexColor(quick[hwEditor.activeColorSlot], '#1F2937');

    const head = document.createElement('div');
    head.className = 'mgr-color-head';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mgr-color-nav';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeMgrColorOverlay);
    const title = document.createElement('span');
    title.textContent = 'ペンのカラー';
    const sp = document.createElement('div');
    sp.style.width = '28px';
    head.append(closeBtn, title, sp);
    el.appendChild(head);

    const body = document.createElement('div');
    body.className = 'mgr-color-body';
    const grid = document.createElement('div');
    grid.className = 'mgr-preset-grid';
    presets.forEach((hex) => {
      const norm = normalizeHexColor(hex);
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'mgr-preset-dot' + (norm === activeHex ? ' active' : '');
      dot.style.backgroundColor = norm;
      dot.addEventListener('click', async () => {
        const nextQuick = [...getMgrPenQuickColors()];
        nextQuick[hwEditor.activeColorSlot] = norm;
        if (!state.meta.settings) state.meta.settings = deepClone(DEFAULT_META.settings);
        state.meta.settings.penQuickColors = nextQuick;
        state.meta = await api.saveMeta(state.meta);
        hwEditor.tool = 'pen';
        hwEditor.color = norm;
        closeMgrColorOverlay();
        updateHwModalControls();
      });
      grid.appendChild(dot);
    });
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'mgr-preset-add';
    addBtn.textContent = '+';
    addBtn.addEventListener('click', openMgrColorCustom);
    grid.appendChild(addBtn);

    body.appendChild(grid);
    el.appendChild(body);
    el.classList.remove('hidden');
  }

  function openMgrColorCustom() {
    const el = document.getElementById('hw-color-overlay');
    if (!el) return;
    hwEditor.colorOverlayMode = 'custom';
    el.textContent = '';
    const quick = getMgrPenQuickColors();
    let workingHex = normalizeHexColor(quick[hwEditor.activeColorSlot], '#1F2937');

    const head = document.createElement('div');
    head.className = 'mgr-color-head';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'mgr-color-nav';
    backBtn.textContent = '‹';
    backBtn.addEventListener('click', openMgrColorPresets);
    const title = document.createElement('span');
    title.textContent = 'カスタムカラー';
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'mgr-btn sm primary';
    doneBtn.textContent = '完了';
    doneBtn.addEventListener('click', closeMgrColorOverlay);
    head.append(backBtn, title, doneBtn);
    el.appendChild(head);

    const body = document.createElement('div');
    body.className = 'mgr-color-body';
    const matrix = document.createElement('div');
    matrix.className = 'mgr-matrix-grid';

    const controls = document.createElement('div');
    controls.className = 'mgr-custom-row';
    const addPresetBtn = document.createElement('button');
    addPresetBtn.type = 'button';
    addPresetBtn.className = 'mgr-btn sm';
    addPresetBtn.textContent = '＋ プリセットに追加';

    const hexPill = document.createElement('div');
    hexPill.className = 'mgr-hex-pill';
    const hexLbl = document.createElement('span');
    hexLbl.textContent = 'HEX';
    const hexInput = document.createElement('input');
    hexInput.type = 'text';
    hexInput.className = 'mgr-hex-input';
    hexInput.maxLength = 6;
    hexInput.value = workingHex.slice(1);
    hexPill.append(hexLbl, hexInput);

    const wheel = document.createElement('input');
    wheel.type = 'color';
    wheel.className = 'mgr-hw-color-input';
    wheel.value = workingHex;

    async function commitColor(nextHex) {
      workingHex = normalizeHexColor(nextHex, workingHex);
      hexInput.value = workingHex.slice(1);
      wheel.value = workingHex;
      matrix.querySelectorAll('.mgr-matrix-cell').forEach((c) => {
        c.classList.toggle('picked', c.dataset.hex === workingHex);
      });
      const nextQuick = [...getMgrPenQuickColors()];
      nextQuick[hwEditor.activeColorSlot] = workingHex;
      if (!state.meta.settings) state.meta.settings = deepClone(DEFAULT_META.settings);
      state.meta.settings.penQuickColors = nextQuick;
      state.meta = await api.saveMeta(state.meta);
      hwEditor.tool = 'pen';
      hwEditor.color = workingHex;
      updateHwModalControls();
    }

    MGR_MATRIX_LIGHTS.forEach((light) => {
      MGR_MATRIX_HUES.forEach((hue) => {
        const hex = hue === null ? mgrHslToHex(0, 0, Math.round((light - 18) * 1.45)) : mgrHslToHex(hue, 82, light);
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'mgr-matrix-cell' + (hex === workingHex ? ' picked' : '');
        cell.dataset.hex = hex;
        cell.style.backgroundColor = hex;
        cell.addEventListener('click', () => commitColor(hex));
        matrix.appendChild(cell);
      });
    });

    addPresetBtn.addEventListener('click', async () => {
      const nextPresets = [...getMgrPenColorPresets()];
      if (!nextPresets.includes(workingHex)) {
        nextPresets.push(workingHex);
        if (!state.meta.settings) state.meta.settings = deepClone(DEFAULT_META.settings);
        state.meta.settings.penColorPresets = nextPresets;
        state.meta = await api.saveMeta(state.meta);
        showToast('ペンのプリセットに追加しました');
      }
      openMgrColorPresets();
    });

    hexInput.addEventListener('change', () => {
      const clean = hexInput.value.trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{6}$/.test(clean)) commitColor('#' + clean);
      else hexInput.value = workingHex.slice(1);
    });
    wheel.addEventListener('input', () => commitColor(wheel.value));

    controls.append(addPresetBtn, hexPill, wheel);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'mgr-color-del';
    delBtn.textContent = 'カラーを削除';
    delBtn.addEventListener('click', async () => {
      const curPresets = [...getMgrPenColorPresets()];
      const idx = curPresets.indexOf(workingHex);
      if (idx >= 0 && curPresets.length > 1) {
        curPresets.splice(idx, 1);
        state.meta.settings.penColorPresets = curPresets;
        showToast('プリセットから削除しました');
      }
      const fb = DEFAULT_META.settings.penQuickColors[hwEditor.activeColorSlot] || '#1F2937';
      const nextQuick = [...getMgrPenQuickColors()];
      nextQuick[hwEditor.activeColorSlot] = fb;
      state.meta.settings.penQuickColors = nextQuick;
      state.meta = await api.saveMeta(state.meta);
      hwEditor.tool = 'pen';
      hwEditor.color = fb;
      updateHwModalControls();
      openMgrColorPresets();
    });

    body.append(matrix, controls, delBtn);
    el.appendChild(body);
    el.classList.remove('hidden');
  }

  function renderHwModalCanvas() {
    const svg = document.getElementById('hw-modal-svg');
    if (!svg) return;
    svg.textContent = '';
    for (const st of hwEditor.strokes) {
      const p = createStrokePathEl(st);
      if (p) svg.appendChild(p);
    }
  }

  function updateHwModalControls() {
    document.querySelectorAll('.hw-tool-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === hwEditor.tool);
    });
    document.querySelectorAll('.hw-width-btn').forEach((b) => {
      b.classList.toggle('active', hwEditor.tool === 'pen' && Number(b.dataset.width) === hwEditor.width);
    });

    const quickHost = document.getElementById('hw-quick-colors');
    if (quickHost) {
      quickHost.textContent = '';
      const quick = getMgrPenQuickColors();
      quick.forEach((hex, idx) => {
        const norm = normalizeHexColor(hex);
        const isAct = hwEditor.tool === 'pen' && idx === hwEditor.activeColorSlot;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mgr-hw-qcolor' + (isAct ? ' active' : '');
        btn.style.backgroundColor = norm;
        if (isAct) {
          const chev = document.createElementNS(SVG_NS, 'svg');
          chev.setAttribute('viewBox', '0 0 10 10');
          chev.setAttribute('width', '10');
          chev.setAttribute('height', '10');
          chev.setAttribute('fill', 'none');
          chev.setAttribute('stroke', isDarkHex(norm) ? '#FFFFFF' : '#111827');
          chev.setAttribute('stroke-width', '1.8');
          chev.setAttribute('stroke-linecap', 'round');
          chev.setAttribute('stroke-linejoin', 'round');
          const p = document.createElementNS(SVG_NS, 'path');
          p.setAttribute('d', 'M3.5 2 L6.5 5 L3.5 8');
          chev.appendChild(p);
          btn.appendChild(chev);
        }
        btn.addEventListener('click', () => {
          if (hwEditor.tool === 'pen' && idx === hwEditor.activeColorSlot) {
            if (hwEditor.colorOverlayMode === 'presets') closeMgrColorOverlay();
            else openMgrColorPresets();
          } else {
            hwEditor.activeColorSlot = idx;
            hwEditor.tool = 'pen';
            hwEditor.color = norm;
            closeMgrColorOverlay();
            updateHwModalControls();
          }
        });
        quickHost.appendChild(btn);
      });
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'mgr-hw-qadd';
      addBtn.textContent = '+';
      addBtn.title = 'カスタムカラーを選ぶ';
      addBtn.addEventListener('click', () => {
        if (hwEditor.colorOverlayMode === 'custom') closeMgrColorOverlay();
        else {
          hwEditor.tool = 'pen';
          openMgrColorCustom();
          updateHwModalControls();
        }
      });
      quickHost.appendChild(addBtn);
    }

    document.getElementById('hw-undo-btn').disabled = hwEditor.undoStack.length === 0;
    document.getElementById('hw-redo-btn').disabled = hwEditor.redoStack.length === 0;
  }

  function openHandwritingEditor(pageData, ann) {
    hwEditor.pageData = pageData;
    hwEditor.ann = ann;
    hwEditor.strokes = deepClone(
      (ann.note && ann.note.handwriting && Array.isArray(ann.note.handwriting.strokes)
        ? ann.note.handwriting.strokes
        : [])
    );
    hwEditor.undoStack = [];
    hwEditor.redoStack = [];
    hwEditor.tool = 'pen';
    const q = getMgrPenQuickColors();
    hwEditor.activeColorSlot = 0;
    hwEditor.color = normalizeHexColor(q[0], '#1F2937');
    closeMgrColorOverlay();
    hwEditor.isDown = false;
    hwEditor.activeStroke = null;
    hwEditor.activePathEl = null;

    const wrap = document.getElementById('hw-modal-canvas-wrap');
    const paper = getPaperColor(ann.note && ann.note.paperColorId);
    const pattern = (ann.note && ann.note.pattern) || 'grid';
    applyPaperPattern(wrap, paper, pattern);

    const title = getAnnotationExcerpt(ann).slice(0, 28) || '手書きメモ';
    document.getElementById('hw-modal-title').textContent = '手書きメモ：' + title;
    document.getElementById('hw-clear-confirm').classList.add('hidden');
    document.getElementById('hw-modal-backdrop').classList.remove('hidden');

    renderHwModalCanvas();
    updateHwModalControls();
  }

  function closeHandwritingEditor() {
    closeMgrColorOverlay();
    hwEditor.isDown = false;
    hwEditor.activeStroke = null;
    hwEditor.activePathEl = null;
    document.getElementById('hw-modal-backdrop').classList.add('hidden');
  }

  function hwClientToSvgPoint(clientX, clientY) {
    const svg = document.getElementById('hw-modal-svg');
    const ctm = typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null;
    if (ctm && typeof svg.createSVGPoint === 'function') {
      try {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const svgPt = pt.matrixTransform(ctm.inverse());
        return {
          x: Math.max(0, Math.min(500, svgPt.x)),
          y: Math.max(0, Math.min(500, svgPt.y))
        };
      } catch {
        // fallback below
      }
    }
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scale = Math.min(rect.width / 500, rect.height / 500);
    const offsetX = (rect.width - 500 * scale) / 2;
    const offsetY = (rect.height - 500 * scale) / 2;
    return {
      x: Math.max(0, Math.min(500, (clientX - rect.left - offsetX) / scale)),
      y: Math.max(0, Math.min(500, (clientY - rect.top - offsetY) / scale))
    };
  }

  function hwEraseAt(x, y) {
    const radius = 16;
    const hitIdx = hwEditor.strokes.findIndex((st) => {
      const pts = st && st.points;
      if (!Array.isArray(pts)) return false;
      if (typeof pts[0] === 'number') {
        for (let i = 0; i + 1 < pts.length; i += 2) {
          if (Math.hypot(pts[i] - x, pts[i + 1] - y) <= radius) return true;
        }
        return false;
      }
      return pts.some((p) => Math.hypot((p.x || 0) - x, (p.y || 0) - y) <= radius);
    });
    if (hitIdx >= 0) {
      hwEditor.undoStack.push(deepClone(hwEditor.strokes));
      hwEditor.redoStack = [];
      hwEditor.strokes.splice(hitIdx, 1);
      renderHwModalCanvas();
      updateHwModalControls();
    }
  }

  function parseNoteLinkTarget(rawTarget) {
    const clean = String(rawTarget || '').trim();
    const slashIdx = clean.indexOf('/');
    if (slashIdx > 0) {
      return {
        urlHash: clean.slice(0, slashIdx),
        annId: clean.slice(slashIdx + 1)
      };
    }
    return { urlHash: null, annId: clean };
  }

  function appendSafeNoteLinks(parentEl, textChunk, pageData) {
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
        const isCrossPage = Boolean(parsed.urlHash && parsed.urlHash !== pageData.urlHash);
        const targetExists = isCrossPage
          ? Boolean(state.meta && state.meta.pages && state.meta.pages[parsed.urlHash])
          : Boolean(pageData.annotations && pageData.annotations.some((a) => a.id === parsed.annId));

        const a = document.createElement('a');
        a.className = 'mgr-int-link' + (!targetExists ? ' broken' : '');
        a.href = '#';
        a.textContent = (isCrossPage ? '⇄ ' : '↗ ') + label;
        a.addEventListener('click', async (e) => {
          e.preventDefault();
          if (isCrossPage) {
            if (!state.meta || !state.meta.pages || !state.meta.pages[parsed.urlHash]) {
              showToast('リンク先の記事が見つかりません');
              return;
            }
            await selectArticle(parsed.urlHash);
            const targetEl = document.querySelector('[data-ann-id="' + parsed.annId + '"]');
            if (targetEl) {
              targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              targetEl.classList.add('mgr-ann-highlight');
              setTimeout(() => targetEl.classList.remove('mgr-ann-highlight'), 1400);
            }
            return;
          }
          if (!targetExists) {
            showToast('リンク先のメモは削除されています');
            return;
          }
          if (state.selectedUrlHash !== pageData.urlHash) {
            await selectArticle(pageData.urlHash);
          }
          const targetEl = document.querySelector('[data-ann-id="' + parsed.annId + '"]');
          if (targetEl) {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            targetEl.classList.add('mgr-ann-highlight');
            setTimeout(() => targetEl.classList.remove('mgr-ann-highlight'), 1400);
          }
        });
        parentEl.appendChild(a);
      } else if (match[4] && match[5]) {
        const safeHref = safeHttpUrl(match[5]);
        if (safeHref) {
          const a = document.createElement('a');
          a.className = 'mgr-ext-link';
          a.textContent = match[4];
          a.href = safeHref;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          parentEl.appendChild(a);
        } else {
          parentEl.appendChild(document.createTextNode(match[0]));
        }
      }
      lastIndex = tokenRegex.lastIndex;
      match = tokenRegex.exec(textChunk);
    }

    if (lastIndex < textChunk.length) {
      parentEl.appendChild(document.createTextNode(textChunk.slice(lastIndex)));
    }
  }

  function renderSafeNoteText(container, bodyText, pageData, noteTextObj) {
    container.textContent = '';
    if (noteTextObj && typeof noteTextObj === 'object') {
      if (noteTextObj.fontSize) container.style.fontSize = getTextSizePx(noteTextObj.fontSize) + 'px';
      if (noteTextObj.fontFamily) container.style.fontFamily = getTextFontCss(noteTextObj.fontFamily);
      if (noteTextObj.color && isValidHexColor(noteTextObj.color)) {
        container.style.color = normalizeHexColor(noteTextObj.color);
      }
    }
    if (!bodyText) return;
    const styleRegex = /\{style:([a-zA-Z0-9#,=_-]+)\|([^{}]+)\}/g;
    let lastIndex = 0;
    let match = styleRegex.exec(bodyText);

    while (match !== null) {
      if (match.index > lastIndex) {
        appendSafeNoteLinks(container, bodyText.slice(lastIndex, match.index), pageData);
      }
      const attrs = parseInlineStyleAttrs(match[1]);
      const span = document.createElement('span');
      if (attrs.c) span.style.color = attrs.c;
      if (attrs.s) span.style.fontSize = getTextSizePx(attrs.s) + 'px';
      if (attrs.f) span.style.fontFamily = getTextFontCss(attrs.f);
      appendSafeNoteLinks(span, match[2], pageData);
      container.appendChild(span);

      lastIndex = styleRegex.lastIndex;
      match = styleRegex.exec(bodyText);
    }

    if (lastIndex < bodyText.length) {
      appendSafeNoteLinks(container, bodyText.slice(lastIndex), pageData);
    }
  }

  function getAnnotationExcerpt(ann) {
    if (ann.targetType === 'range' && ann.anchor && ann.anchor.exact) {
      return ann.anchor.exact;
    }
    if (ann.targetType === 'block' && ann.anchor) {
      const prefix = ann.anchor.headingText ? '§ ' + ann.anchor.headingText + ' / ' : '';
      return prefix + (ann.anchor.headText || '（段落）');
    }
    return '';
  }

  async function jumpToOriginalArticle(pageUrl, urlHash, annId) {
    await api.setJumpIntent(urlHash, annId);
    const safeUrl = safeHttpUrl(pageUrl);
    if (safeUrl) {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    } else {
      showToast('元記事のURLが無効です');
    }
  }

  // =========================================================
  // タブ1：ライブラリ ＋ 横断検索統合（案A・Apple メモ風）
  // =========================================================
  async function ensureAllPagesLoaded() {
    if (state.allPagesCache) return state.allPagesCache;
    const hashes = Object.keys((state.meta && state.meta.pages) || {});
    const pages = [];
    for (const h of hashes) {
      const pd = await api.getPage(h);
      if (pd && Array.isArray(pd.annotations)) {
        pages.push(pd);
      }
    }
    state.allPagesCache = pages;
    return pages;
  }

  function renderGlobalFilterControls() {
    const segHost = document.getElementById('lib-global-filter-seg');
    const clearBtn = document.getElementById('lib-search-clear');
    const statusEl = document.getElementById('lib-search-status');

    segHost.textContent = '';
    segHost.appendChild(
      createFilterSeg(state.searchFilters, async (clickedId) => {
        const next = toggleFilterSelection(state.searchFilters, clickedId);
        state.searchFilters = next;
        state.detailFilters = next.slice();
        await refreshLibrary();
      })
    );

    clearBtn.classList.toggle('hidden', state.searchQuery.length === 0);

    if (isSearchActive()) {
      statusEl.textContent =
        state.lastSearchHits.length + ' 件ヒット（' + state.lastSearchCountsByHash.size + ' 記事）';
    } else {
      statusEl.textContent = '';
    }
  }

  async function computeGlobalSearch() {
    const terms = splitSearchTerms(state.searchQuery);
    const pages = await ensureAllPagesLoaded();
    const hits = [];
    const countsByHash = new Map();

    for (const pd of pages) {
      const titleText = pd.title || pd.url || pd.urlHash;
      let countForPage = 0;
      for (const ann of pd.annotations) {
        if (!matchesFilters(ann, state.searchFilters)) continue;
        if (terms.length > 0) {
          const noteBody = stripInlineStyleSyntax((ann.note && ann.note.text && ann.note.text.body) || '');
          const excerpt = (ann.anchor && (ann.anchor.exact || ann.anchor.headText)) || '';
          const heading = (ann.anchor && ann.anchor.headingText) || '';
          const hay = normalizeSearchText(titleText + ' ' + excerpt + ' ' + heading + ' ' + noteBody);
          if (!terms.every((t) => hay.includes(t))) continue;
        }
        hits.push({ pageData: pd, ann });
        countForPage++;
      }
      if (countForPage > 0) {
        countsByHash.set(pd.urlHash, countForPage);
      }
    }

    state.lastSearchHits = hits;
    state.lastSearchCountsByHash = countsByHash;
  }

  async function refreshLibrary() {
    const searching = isSearchActive();
    if (searching) {
      await computeGlobalSearch();
    } else {
      state.lastSearchHits = [];
      state.lastSearchCountsByHash = new Map();
    }
    renderGlobalFilterControls();
    renderLibraryList();
    renderLibraryDetail();
  }

  function collectAllTags() {
    const pages = (state.meta && state.meta.pages) || {};
    const set = new Set();
    for (const entry of Object.values(pages)) {
      if (entry && Array.isArray(entry.tags)) {
        for (const t of entry.tags) if (t) set.add(t);
      }
    }
    return Array.from(set).sort();
  }

  function renderLibraryList() {
    const listEl = document.getElementById('lib-article-list');
    const chipsEl = document.getElementById('lib-tag-chips');
    const countEl = document.getElementById('lib-count');
    const layoutEl = document.getElementById('library-layout');
    const searching = isSearchActive();

    layoutEl.classList.toggle('has-selection', Boolean(state.selectedUrlHash));
    layoutEl.classList.toggle('is-searching', searching);

    // タグ絞り込みチップ
    chipsEl.textContent = '';
    const allTags = collectAllTags();
    if (allTags.length > 0) {
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'mgr-chip' + (state.selectedTag === '' ? ' active' : '');
      allBtn.textContent = 'すべて';
      allBtn.addEventListener('click', () => {
        state.selectedTag = '';
        renderLibraryList();
      });
      chipsEl.appendChild(allBtn);

      for (const tag of allTags) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mgr-chip' + (state.selectedTag === tag ? ' active' : '');
        b.textContent = '#' + tag;
        b.addEventListener('click', () => {
          state.selectedTag = state.selectedTag === tag ? '' : tag;
          renderLibraryList();
        });
        chipsEl.appendChild(b);
      }
    }

    const pages = (state.meta && state.meta.pages) || {};
    let entries = Object.entries(pages);
    if (state.selectedTag) {
      entries = entries.filter(([, p]) => Array.isArray(p.tags) && p.tags.includes(state.selectedTag));
    }
    if (searching) {
      entries = entries.filter(([urlHash]) => state.lastSearchCountsByHash.has(urlHash));
    }

    entries.sort((a, b) => {
      if (state.sortBy === 'count') {
        const ca = searching ? state.lastSearchCountsByHash.get(a[0]) || 0 : a[1].annotationCount || 0;
        const cb = searching ? state.lastSearchCountsByHash.get(b[0]) || 0 : b[1].annotationCount || 0;
        return cb - ca;
      }
      return (Date.parse(b[1].updatedAt || '') || 0) - (Date.parse(a[1].updatedAt || '') || 0);
    });

    countEl.textContent = entries.length + ' 記事';
    listEl.textContent = '';

    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mgr-empty-state';
      empty.textContent = searching
        ? '一致する記事はありません。'
        : '保存されている記事はまだありません。';
      listEl.appendChild(empty);
      return;
    }

    for (const [urlHash, entry] of entries) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mgr-article-card' + (state.selectedUrlHash === urlHash ? ' selected' : '');
      card.addEventListener('click', () => {
        if (searching && state.selectedUrlHash === urlHash) {
          // 検索中に選択済み記事を再タップすると全記事ヒット表示へ戻す
          state.selectedUrlHash = null;
          state.selectedPage = null;
          renderLibraryList();
          renderLibraryDetail();
        } else {
          selectArticle(urlHash);
        }
      });

      const title = document.createElement('div');
      title.className = 'mgr-article-title';
      title.textContent = entry.title || entry.url || urlHash;
      card.appendChild(title);

      const meta = document.createElement('div');
      meta.className = 'mgr-article-meta';

      if (searching) {
        const hitBadge = document.createElement('span');
        hitBadge.className = 'mgr-hit-badge';
        hitBadge.textContent = state.lastSearchCountsByHash.get(urlHash) + ' 件ヒット';
        meta.appendChild(hitBadge);
      }

      const dom = getDomain(entry.url);
      if (dom) {
        const dSpan = document.createElement('span');
        dSpan.textContent = dom;
        meta.appendChild(dSpan);
      }

      const cSpan = document.createElement('span');
      cSpan.textContent = (entry.annotationCount || 0) + ' 件';
      meta.appendChild(cSpan);

      if (entry.hasHandwriting) {
        const hw = document.createElement('span');
        hw.className = 'mgr-type-pill hw';
        hw.textContent = '手書き';
        meta.appendChild(hw);
      }

      const uSpan = document.createElement('span');
      uSpan.textContent = formatDateShort(entry.updatedAt);
      meta.appendChild(uSpan);

      card.appendChild(meta);

      if (Array.isArray(entry.tags) && entry.tags.length > 0) {
        const tagRow = document.createElement('div');
        tagRow.className = 'mgr-article-meta';
        for (const t of entry.tags) {
          const pill = document.createElement('span');
          pill.className = 'mgr-tag-pill';
          pill.textContent = '#' + t;
          tagRow.appendChild(pill);
        }
        card.appendChild(tagRow);
      }

      listEl.appendChild(card);
    }
  }

  async function selectArticle(urlHash) {
    state.selectedUrlHash = urlHash;
    state.editingAnnId = null;
    state.confirmDeleteAnnId = null;
    state.confirmDeletePage = false;
    state.selectedPage = await api.getPage(urlHash);
    renderLibraryList();
    renderLibraryDetail();
  }

  function renderCrossPageSearchPane(contentEl) {
    const banner = document.createElement('div');
    banner.className = 'mgr-search-results-banner';
    const bText = document.createElement('span');
    bText.textContent =
      '全記事の検索結果：' +
      state.lastSearchHits.length +
      ' 件（' +
      state.lastSearchCountsByHash.size +
      ' 記事）';
    banner.appendChild(bText);

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'mgr-btn sm';
    resetBtn.textContent = '検索をクリア';
    resetBtn.addEventListener('click', async () => {
      state.searchQuery = '';
      state.searchFilters = [];
      state.detailFilters = [];
      document.getElementById('lib-search-input').value = '';
      await refreshLibrary();
    });
    banner.appendChild(resetBtn);
    contentEl.appendChild(banner);

    const grid = document.createElement('div');
    grid.className = 'mgr-ann-grid';

    if (state.lastSearchHits.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mgr-empty-state';
      empty.textContent = '一致する注釈は見つかりませんでした。';
      grid.appendChild(empty);
      contentEl.appendChild(grid);
      return;
    }

    for (const { pageData, ann } of state.lastSearchHits.slice(0, 200)) {
      const card = document.createElement('article');
      card.className = 'mgr-ann-card';

      const artLink = document.createElement('button');
      artLink.type = 'button';
      artLink.className = 'mgr-search-article-link';
      artLink.textContent = pageData.title || pageData.url || pageData.urlHash;
      artLink.addEventListener('click', () => selectArticle(pageData.urlHash));
      card.appendChild(artLink);

      card.appendChild(createTypePills(ann));

      const body = document.createElement('div');
      body.className = 'mgr-ann-body';
      const textCol = document.createElement('div');
      textCol.className = 'mgr-ann-text-col';

      const excerpt = getAnnotationExcerpt(ann);
      if (excerpt) {
        const q = document.createElement('div');
        q.className = 'mgr-quote';
        q.textContent = excerpt;
        textCol.appendChild(q);
      }
      if (ann.note && ann.note.text && ann.note.text.body) {
        const nt = document.createElement('div');
        nt.className = 'mgr-note-text';
        renderSafeNoteText(nt, ann.note.text.body, pageData, ann.note.text);
        textCol.appendChild(nt);
      }
      body.appendChild(textCol);

      if (noteHasHandwriting(ann.note)) {
        body.appendChild(createHandwritingThumbnail(ann.note, () => openHandwritingEditor(pageData, ann)));
      }
      card.appendChild(body);

      const actions = document.createElement('div');
      actions.className = 'mgr-ann-actions';
      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'mgr-btn sm primary';
      jumpBtn.textContent = '元記事の箇所へ飛ぶ';
      jumpBtn.addEventListener('click', () => jumpToOriginalArticle(pageData.url, pageData.urlHash, ann.id));
      actions.appendChild(jumpBtn);

      const openArtBtn = document.createElement('button');
      openArtBtn.type = 'button';
      openArtBtn.className = 'mgr-btn sm';
      openArtBtn.textContent = 'この記事で絞り込む';
      openArtBtn.addEventListener('click', () => selectArticle(pageData.urlHash));
      actions.appendChild(openArtBtn);

      card.appendChild(actions);
      grid.appendChild(card);
    }

    contentEl.appendChild(grid);
  }

  function renderLibraryDetail() {
    const emptyEl = document.getElementById('lib-detail-empty');
    const contentEl = document.getElementById('lib-detail-content');
    const urlHash = state.selectedUrlHash;
    const entry = urlHash && state.meta && state.meta.pages ? state.meta.pages[urlHash] : null;
    const pageData = state.selectedPage;
    const searching = isSearchActive();

    // 検索中かつ記事未選択 → 右ペイン（モバイルでは一覧領域）に全記事横断の検索結果を表示
    if (searching && (!urlHash || !entry || !pageData)) {
      emptyEl.classList.add('hidden');
      contentEl.classList.remove('hidden');
      contentEl.textContent = '';
      renderCrossPageSearchPane(contentEl);
      return;
    }

    if (!urlHash || !entry || !pageData) {
      emptyEl.classList.remove('hidden');
      contentEl.classList.add('hidden');
      contentEl.textContent = '';
      return;
    }

    emptyEl.classList.add('hidden');
    contentEl.classList.remove('hidden');
    contentEl.textContent = '';

    // 検索中に特定記事を選んでいる場合は全記事ヒットへ戻る導線を表示
    if (searching) {
      const backBar = document.createElement('div');
      backBar.className = 'mgr-search-results-banner';
      const txt = document.createElement('span');
      txt.textContent = 'この記事内の検索結果を表示中';
      backBar.appendChild(txt);
      const showAllBtn = document.createElement('button');
      showAllBtn.type = 'button';
      showAllBtn.className = 'mgr-btn sm';
      showAllBtn.textContent = '全記事の結果（' + state.lastSearchHits.length + '件）を見る';
      showAllBtn.addEventListener('click', () => {
        state.selectedUrlHash = null;
        state.selectedPage = null;
        renderLibraryList();
        renderLibraryDetail();
      });
      backBar.appendChild(showAllBtn);
      contentEl.appendChild(backBar);
    }

    // 詳細ヘッダー
    const head = document.createElement('div');
    head.className = 'mgr-detail-head';

    const topRow = document.createElement('div');
    topRow.className = 'mgr-detail-top-row';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'mgr-btn sm mgr-mobile-back';
    backBtn.textContent = searching ? '← 検索結果' : '← 記事一覧';
    backBtn.addEventListener('click', () => {
      state.selectedUrlHash = null;
      state.selectedPage = null;
      renderLibraryList();
      renderLibraryDetail();
    });
    topRow.appendChild(backBtn);

    const actions = document.createElement('div');
    actions.className = 'mgr-inline-actions';

    const safeUrl = safeHttpUrl(pageData.url || entry.url);
    if (safeUrl) {
      const openLink = document.createElement('a');
      openLink.href = safeUrl;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.className = 'mgr-btn sm primary';
      openLink.textContent = '元記事を開く';
      actions.appendChild(openLink);
    }

    const delPageBtn = document.createElement('button');
    delPageBtn.type = 'button';
    delPageBtn.className = 'mgr-btn sm danger';
    delPageBtn.textContent = 'この記事を削除';
    delPageBtn.addEventListener('click', () => {
      state.confirmDeletePage = !state.confirmDeletePage;
      renderLibraryDetail();
    });
    actions.appendChild(delPageBtn);

    topRow.appendChild(actions);
    head.appendChild(topRow);

    if (state.confirmDeletePage) {
      const bar = document.createElement('div');
      bar.className = 'mgr-confirm-bar';
      const txt = document.createElement('span');
      txt.textContent = 'この記事の全注釈（' + pageData.annotations.length + '件）を削除しますか？';
      bar.appendChild(txt);
      const btns = document.createElement('div');
      btns.className = 'mgr-inline-actions';
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'mgr-btn sm danger solid';
      yes.textContent = '削除する';
      yes.addEventListener('click', async () => {
        const res = await api.deletePage(urlHash);
        state.meta = res.meta;
        state.selectedUrlHash = null;
        state.selectedPage = null;
        state.confirmDeletePage = false;
        state.allPagesCache = null;
        await refreshLibrary();
        showToast('記事データを削除しました');
      });
      const no = document.createElement('button');
      no.type = 'button';
      no.className = 'mgr-btn sm';
      no.textContent = 'キャンセル';
      no.addEventListener('click', () => {
        state.confirmDeletePage = false;
        renderLibraryDetail();
      });
      btns.appendChild(yes);
      btns.appendChild(no);
      bar.appendChild(btns);
      head.appendChild(bar);
    }

    const title = document.createElement('h2');
    title.className = 'mgr-detail-title';
    title.textContent = pageData.title || entry.title || urlHash;
    head.appendChild(title);

    // タグ追加・削除
    const tagEditor = document.createElement('div');
    tagEditor.className = 'mgr-tag-editor';
    const tags = Array.isArray(entry.tags) ? entry.tags : [];
    for (const t of tags) {
      const pill = document.createElement('span');
      pill.className = 'mgr-tag-pill';
      const label = document.createElement('span');
      label.textContent = '#' + t;
      pill.appendChild(label);
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'mgr-tag-remove';
      rm.textContent = '×';
      rm.setAttribute('aria-label', t + 'を削除');
      rm.addEventListener('click', async () => {
        entry.tags = tags.filter((x) => x !== t);
        state.meta = await api.saveMeta(state.meta);
        renderLibraryList();
        renderLibraryDetail();
      });
      pill.appendChild(rm);
      tagEditor.appendChild(pill);
    }

    const tagInput = document.createElement('input');
    tagInput.type = 'text';
    tagInput.className = 'mgr-tag-input';
    tagInput.placeholder = 'タグを追加...';
    const addTag = async () => {
      const v = tagInput.value.trim().replace(/^#+/, '');
      if (!v) return;
      if (!Array.isArray(entry.tags)) entry.tags = [];
      if (!entry.tags.includes(v)) {
        entry.tags.push(v);
        state.meta = await api.saveMeta(state.meta);
        renderLibraryList();
        renderLibraryDetail();
      } else {
        tagInput.value = '';
      }
    };
    tagInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        addTag();
      }
    });
    const addTagBtn = document.createElement('button');
    addTagBtn.type = 'button';
    addTagBtn.className = 'mgr-btn sm';
    addTagBtn.textContent = '追加';
    addTagBtn.addEventListener('click', addTag);

    tagEditor.appendChild(tagInput);
    tagEditor.appendChild(addTagBtn);
    head.appendChild(tagEditor);

    // 記事内4択フィルタ（上部グローバル検索と同期しない場合は独立利用可）
    if (!searching) {
      head.appendChild(
        createFilterSeg(state.detailFilters, (clickedId) => {
          state.detailFilters = toggleFilterSelection(state.detailFilters, clickedId);
          renderLibraryDetail();
        })
      );
    }
    contentEl.appendChild(head);

    // 注釈カード一覧
    const grid = document.createElement('div');
    grid.className = 'mgr-ann-grid';
    const terms = splitSearchTerms(state.searchQuery);
    const activeFilters = searching ? state.searchFilters : state.detailFilters;
    const titleText = pageData.title || pageData.url || urlHash;

    const filtered = pageData.annotations.filter((ann) => {
      if (!matchesFilters(ann, activeFilters)) return false;
      if (terms.length > 0) {
        const noteBody = (ann.note && ann.note.text && ann.note.text.body) || '';
        const excerpt = (ann.anchor && (ann.anchor.exact || ann.anchor.headText)) || '';
        const heading = (ann.anchor && ann.anchor.headingText) || '';
        const hay = normalizeSearchText(titleText + ' ' + excerpt + ' ' + heading + ' ' + noteBody);
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mgr-empty-state';
      empty.textContent = '該当する注釈はありません。';
      grid.appendChild(empty);
      contentEl.appendChild(grid);
      return;
    }

    for (const ann of filtered) {
      grid.appendChild(buildLibraryAnnotationCard(pageData, ann));
    }
    contentEl.appendChild(grid);
  }

  function buildLibraryAnnotationCard(pageData, ann) {
    const card = document.createElement('article');
    card.className = 'mgr-ann-card';
    card.dataset.annId = ann.id;
    card.appendChild(createTypePills(ann));

    const body = document.createElement('div');
    body.className = 'mgr-ann-body';

    const textCol = document.createElement('div');
    textCol.className = 'mgr-ann-text-col';

    const excerpt = getAnnotationExcerpt(ann);
    if (excerpt) {
      const q = document.createElement('div');
      q.className = 'mgr-quote';
      q.textContent = excerpt;
      textCol.appendChild(q);
    }

    if (state.editingAnnId === ann.id) {
      const ta = document.createElement('textarea');
      ta.className = 'mgr-note-textarea';
      ta.value = (ann.note && ann.note.text && ann.note.text.body) || '';
      textCol.appendChild(ta);

      const editActions = document.createElement('div');
      editActions.className = 'mgr-inline-actions';
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'mgr-btn sm primary';
      saveBtn.textContent = '保存';
      saveBtn.addEventListener('click', async () => {
        if (!ann.note) {
          ann.note = {
            activeTab: 'text',
            paperColorId: (state.meta.settings && state.meta.settings.defaultPaperColorId) || 'paper-cream',
            pattern: (state.meta.settings && state.meta.settings.defaultPattern) || 'grid',
            text: { body: '' },
            handwriting: { strokes: [] }
          };
        }
        if (!ann.note.text) ann.note.text = { body: '' };
        ann.note.text.body = ta.value;
        ann.updatedAt = new Date().toISOString();
        const res = await api.savePage(pageData);
        state.meta = res.meta;
        state.editingAnnId = null;
        state.allPagesCache = null;
        await refreshLibrary();
        showToast('メモを保存しました');
      });
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'mgr-btn sm';
      cancelBtn.textContent = 'キャンセル';
      cancelBtn.addEventListener('click', () => {
        state.editingAnnId = null;
        renderLibraryDetail();
      });
      editActions.appendChild(saveBtn);
      editActions.appendChild(cancelBtn);
      textCol.appendChild(editActions);
    } else if (ann.note && ann.note.text && ann.note.text.body) {
      const nt = document.createElement('div');
      nt.className = 'mgr-note-text';
      renderSafeNoteText(nt, ann.note.text.body, pageData, ann.note.text);
      textCol.appendChild(nt);
    }

    body.appendChild(textCol);

    if (noteHasHandwriting(ann.note)) {
      body.appendChild(createHandwritingThumbnail(ann.note, () => openHandwritingEditor(pageData, ann)));
    }

    card.appendChild(body);

    const actions = document.createElement('div');
    actions.className = 'mgr-ann-actions';

    const jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'mgr-btn sm primary';
    jumpBtn.textContent = '元記事の箇所へ飛ぶ';
    jumpBtn.addEventListener('click', () => jumpToOriginalArticle(pageData.url, pageData.urlHash, ann.id));
    actions.appendChild(jumpBtn);

    if (state.editingAnnId !== ann.id) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'mgr-btn sm';
      editBtn.textContent = ann.note ? 'メモを編集' : 'メモを追加';
      editBtn.addEventListener('click', () => {
        state.editingAnnId = ann.id;
        renderLibraryDetail();
      });
      actions.appendChild(editBtn);
    }

    const hwEditBtn = document.createElement('button');
    hwEditBtn.type = 'button';
    hwEditBtn.className = 'mgr-btn sm';
    hwEditBtn.textContent = noteHasHandwriting(ann.note) ? '手書きを編集' : '手書きを追加';
    hwEditBtn.addEventListener('click', () => openHandwritingEditor(pageData, ann));
    actions.appendChild(hwEditBtn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'mgr-btn sm danger';
    delBtn.textContent = '削除';
    delBtn.addEventListener('click', () => {
      state.confirmDeleteAnnId = state.confirmDeleteAnnId === ann.id ? null : ann.id;
      renderLibraryDetail();
    });
    actions.appendChild(delBtn);

    card.appendChild(actions);

    if (state.confirmDeleteAnnId === ann.id) {
      const bar = document.createElement('div');
      bar.className = 'mgr-confirm-bar';
      const msg = document.createElement('span');
      msg.textContent = 'この注釈を削除しますか？';
      bar.appendChild(msg);
      const btns = document.createElement('div');
      btns.className = 'mgr-inline-actions';
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'mgr-btn sm danger solid';
      yes.textContent = '削除する';
      yes.addEventListener('click', async () => {
        pageData.annotations = pageData.annotations.filter((a) => a.id !== ann.id);
        const res = await api.savePage(pageData);
        state.meta = res.meta;
        state.confirmDeleteAnnId = null;
        state.allPagesCache = null;
        if (!state.meta.pages[pageData.urlHash]) {
          state.selectedUrlHash = null;
          state.selectedPage = null;
        }
        await refreshLibrary();
        showToast('注釈を削除しました');
      });
      const no = document.createElement('button');
      no.type = 'button';
      no.className = 'mgr-btn sm';
      no.textContent = 'キャンセル';
      no.addEventListener('click', () => {
        state.confirmDeleteAnnId = null;
        renderLibraryDetail();
      });
      btns.appendChild(yes);
      btns.appendChild(no);
      bar.appendChild(btns);
      card.appendChild(bar);
    }

    return card;
  }

  // =========================================================
  // タブ2：設定・保全
  // =========================================================
  function renderSettings() {
    if (!state.meta) return;
    const hlList = document.getElementById('hl-palette-list');
    const paperList = document.getElementById('paper-palette-list');

    hlList.textContent = '';
    for (const col of state.meta.highlightPalette) {
      const row = document.createElement('div');
      row.className = 'mgr-palette-row';

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.value = col.hex || '#FFE600';
      colorInput.addEventListener('change', async () => {
        col.hex = colorInput.value;
        state.meta = await api.saveMeta(state.meta);
        showToast('マーカー色を更新しました');
      });

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.value = col.label || '';
      nameInput.addEventListener('change', async () => {
        col.label = nameInput.value.trim() || '無題';
        state.meta = await api.saveMeta(state.meta);
        showToast('色名を更新しました');
      });

      const alphaWrap = document.createElement('label');
      alphaWrap.className = 'mgr-alpha-label';
      const alphaText = document.createElement('span');
      alphaText.textContent = Math.round((col.alpha || 0.35) * 100) + '%';
      const alphaInput = document.createElement('input');
      alphaInput.type = 'range';
      alphaInput.min = '0.15';
      alphaInput.max = '0.75';
      alphaInput.step = '0.01';
      alphaInput.value = String(col.alpha || 0.35);
      alphaInput.addEventListener('input', () => {
        alphaText.textContent = Math.round(Number(alphaInput.value) * 100) + '%';
      });
      alphaInput.addEventListener('change', async () => {
        col.alpha = Number(alphaInput.value);
        state.meta = await api.saveMeta(state.meta);
        showToast('不透明度を更新しました');
      });
      alphaWrap.appendChild(alphaInput);
      alphaWrap.appendChild(alphaText);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mgr-btn sm danger';
      delBtn.textContent = '削除';
      delBtn.disabled = state.meta.highlightPalette.length <= 1;
      delBtn.addEventListener('click', async () => {
        state.meta.highlightPalette = state.meta.highlightPalette.filter((c) => c.id !== col.id);
        state.meta = await api.saveMeta(state.meta);
        renderSettings();
      });

      row.appendChild(colorInput);
      row.appendChild(nameInput);
      row.appendChild(alphaWrap);
      row.appendChild(delBtn);
      hlList.appendChild(row);
    }

    paperList.textContent = '';
    for (const p of state.meta.paperPalette) {
      const row = document.createElement('div');
      row.className = 'mgr-palette-row';

      const bgInput = document.createElement('input');
      bgInput.type = 'color';
      bgInput.value = p.bgHex || '#FFF9D6';
      bgInput.title = '背景色';
      bgInput.addEventListener('change', async () => {
        p.bgHex = bgInput.value;
        state.meta = await api.saveMeta(state.meta);
        showToast('紙色を更新しました');
      });

      const lineInput = document.createElement('input');
      lineInput.type = 'color';
      lineInput.value = p.lineHex || '#E8DCB0';
      lineInput.title = '罫線色';
      lineInput.addEventListener('change', async () => {
        p.lineHex = lineInput.value;
        state.meta = await api.saveMeta(state.meta);
        showToast('罫線色を更新しました');
      });

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.value = p.label || '';
      nameInput.addEventListener('change', async () => {
        p.label = nameInput.value.trim() || '無題';
        state.meta = await api.saveMeta(state.meta);
        showToast('紙色名を更新しました');
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mgr-btn sm danger';
      delBtn.textContent = '削除';
      delBtn.disabled = state.meta.paperPalette.length <= 1;
      delBtn.addEventListener('click', async () => {
        state.meta.paperPalette = state.meta.paperPalette.filter((x) => x.id !== p.id);
        state.meta = await api.saveMeta(state.meta);
        renderSettings();
      });

      row.appendChild(bgInput);
      row.appendChild(lineInput);
      row.appendChild(nameInput);
      row.appendChild(delBtn);
      paperList.appendChild(row);
    }

    renderTextSettings();
  }

  function renderTextSettings() {
    if (!state.meta) return;
    if (!state.meta.settings) state.meta.settings = deepClone(DEFAULT_META.settings);
    const s = state.meta.settings;
    const curSize = TEXT_SIZES.some((x) => x.id === s.defaultTextSize) ? s.defaultTextSize : 'md';
    const curFont = TEXT_FONTS.some((x) => x.id === s.defaultTextFont) ? s.defaultTextFont : 'sans';
    const curColor = normalizeHexColor(s.defaultTextColor, '#1F2937');

    const sizeHost = document.getElementById('default-text-size-group');
    const fontHost = document.getElementById('default-text-font-group');
    const colorInput = document.getElementById('default-text-color-input');
    const swatchHost = document.getElementById('default-text-color-swatches');
    const preview = document.getElementById('default-text-preview');
    if (!sizeHost || !fontHost || !colorInput || !swatchHost || !preview) return;

    sizeHost.textContent = '';
    for (const sz of TEXT_SIZES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mgr-btn sm' + (curSize === sz.id ? ' primary' : '');
      btn.textContent = sz.label + '（' + sz.px + 'px）';
      btn.addEventListener('click', async () => {
        state.meta.settings.defaultTextSize = sz.id;
        state.meta = await api.saveMeta(state.meta);
        renderTextSettings();
        showToast('初期文字サイズを更新しました');
      });
      sizeHost.appendChild(btn);
    }

    fontHost.textContent = '';
    for (const fn of TEXT_FONTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mgr-btn sm' + (curFont === fn.id ? ' primary' : '');
      btn.textContent = fn.label;
      btn.addEventListener('click', async () => {
        state.meta.settings.defaultTextFont = fn.id;
        state.meta = await api.saveMeta(state.meta);
        renderTextSettings();
        showToast('初期フォントを更新しました');
      });
      fontHost.appendChild(btn);
    }

    colorInput.value = curColor;

    swatchHost.textContent = '';
    const quickSwatches = ['#1F2937', '#DC2626', '#2563EB', '#0B8043', '#7B1FA2'];
    for (const hex of quickSwatches) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'mgr-hw-swatch' + (curColor === hex ? ' active' : '');
      sw.style.background = hex;
      sw.setAttribute('aria-label', hex);
      sw.addEventListener('click', async () => {
        state.meta.settings.defaultTextColor = hex;
        state.meta = await api.saveMeta(state.meta);
        renderTextSettings();
        showToast('初期文字色を更新しました');
      });
      swatchHost.appendChild(sw);
    }

    preview.style.fontSize = getTextSizePx(curSize) + 'px';
    preview.style.fontFamily = getTextFontCss(curFont);
    preview.style.color = curColor;
  }

  // =========================================================
  // タブ切り替え & イベント結線
  // =========================================================
  function switchTab(tabName) {
    document.querySelectorAll('.mgr-tab').forEach((btn) => {
      const isAct = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    document.getElementById('tab-library').classList.toggle('active', tabName === 'library');
    document.getElementById('tab-settings').classList.toggle('active', tabName === 'settings');

    if (tabName === 'settings') renderSettings();
  }

  function wireEvents() {
    document.querySelectorAll('.mgr-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('lib-sort').addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderLibraryList();
    });

    const searchInput = document.getElementById('lib-search-input');
    const searchClear = document.getElementById('lib-search-clear');
    searchInput.addEventListener('input', async () => {
      state.searchQuery = searchInput.value;
      await refreshLibrary();
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        searchInput.blur();
      }
    });
    searchClear.addEventListener('click', async () => {
      state.searchQuery = '';
      searchInput.value = '';
      await refreshLibrary();
    });

    document.getElementById('add-hl-color-btn').addEventListener('click', async () => {
      state.meta.highlightPalette.push({
        id: genId('hl'),
        label: '新色',
        hex: '#A78BFA',
        alpha: 0.34
      });
      state.meta = await api.saveMeta(state.meta);
      renderSettings();
      showToast('マーカー色を追加しました');
    });

    document.getElementById('add-paper-color-btn').addEventListener('click', async () => {
      state.meta.paperPalette.push({
        id: genId('paper'),
        label: '新紙色',
        bgHex: '#F3F4F6',
        lineHex: '#D1D5DB'
      });
      state.meta = await api.saveMeta(state.meta);
      renderSettings();
      showToast('紙色を追加しました');
    });

    const resetHlConfirm = document.getElementById('reset-hl-confirm');
    document.getElementById('reset-hl-palette-btn').addEventListener('click', () => {
      resetHlConfirm.classList.toggle('hidden');
    });
    document.getElementById('reset-hl-no').addEventListener('click', () => {
      resetHlConfirm.classList.add('hidden');
    });
    document.getElementById('reset-hl-yes').addEventListener('click', async () => {
      state.meta.highlightPalette = deepClone(DEFAULT_META.highlightPalette);
      state.meta.settings.defaultHighlightColorId = DEFAULT_META.settings.defaultHighlightColorId;
      state.meta = await api.saveMeta(state.meta);
      resetHlConfirm.classList.add('hidden');
      renderSettings();
      renderLibraryDetail();
      showToast('マーカー色をデフォルトに戻しました');
    });

    const resetPaperConfirm = document.getElementById('reset-paper-confirm');
    document.getElementById('reset-paper-palette-btn').addEventListener('click', () => {
      resetPaperConfirm.classList.toggle('hidden');
    });
    document.getElementById('reset-paper-no').addEventListener('click', () => {
      resetPaperConfirm.classList.add('hidden');
    });
    document.getElementById('reset-paper-yes').addEventListener('click', async () => {
      state.meta.paperPalette = deepClone(DEFAULT_META.paperPalette);
      state.meta.settings.defaultPaperColorId = DEFAULT_META.settings.defaultPaperColorId;
      state.meta = await api.saveMeta(state.meta);
      resetPaperConfirm.classList.add('hidden');
      renderSettings();
      renderLibraryDetail();
      showToast('紙色をデフォルトに戻しました');
    });

    const defaultTextColorInput = document.getElementById('default-text-color-input');
    if (defaultTextColorInput) {
      defaultTextColorInput.addEventListener('change', async () => {
        if (!state.meta.settings) state.meta.settings = deepClone(DEFAULT_META.settings);
        state.meta.settings.defaultTextColor = normalizeHexColor(defaultTextColorInput.value, '#1F2937');
        state.meta = await api.saveMeta(state.meta);
        renderTextSettings();
        showToast('初期文字色を更新しました');
      });
    }

    const resetTextConfirm = document.getElementById('reset-text-confirm');
    const resetTextBtn = document.getElementById('reset-text-settings-btn');
    if (resetTextBtn && resetTextConfirm) {
      resetTextBtn.addEventListener('click', () => {
        resetTextConfirm.classList.toggle('hidden');
      });
      document.getElementById('reset-text-no').addEventListener('click', () => {
        resetTextConfirm.classList.add('hidden');
      });
      document.getElementById('reset-text-yes').addEventListener('click', async () => {
        if (!state.meta.settings) state.meta.settings = deepClone(DEFAULT_META.settings);
        state.meta.settings.defaultTextSize = DEFAULT_META.settings.defaultTextSize;
        state.meta.settings.defaultTextFont = DEFAULT_META.settings.defaultTextFont;
        state.meta.settings.defaultTextColor = DEFAULT_META.settings.defaultTextColor;
        state.meta.settings.textQuickColors = deepClone(DEFAULT_META.settings.textQuickColors);
        state.meta.settings.textColorPresets = deepClone(DEFAULT_META.settings.textColorPresets);
        state.meta = await api.saveMeta(state.meta);
        resetTextConfirm.classList.add('hidden');
        renderTextSettings();
        showToast('テキストの初期設定をデフォルトに戻しました');
      });
    }

    document.getElementById('export-json-btn').addEventListener('click', async () => {
      const backup = await api.exportAll();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      const stamp =
        d.getFullYear() +
        String(d.getMonth() + 1).padStart(2, '0') +
        String(d.getDate()).padStart(2, '0');
      a.href = url;
      a.download = 'site-highlighter-backup-' + stamp + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('バックアップJSONをダウンロードしました');
    });

    const fileInput = document.getElementById('import-file-input');
    const previewEl = document.getElementById('import-preview');
    const mergeBtn = document.getElementById('import-merge-btn');
    const overwriteBtn = document.getElementById('import-overwrite-btn');
    const confirmBar = document.getElementById('import-overwrite-confirm');

    fileInput.addEventListener('change', async () => {
      confirmBar.classList.add('hidden');
      const file = fileInput.files && fileInput.files[0];
      if (!file) {
        state.pendingImportData = null;
        previewEl.classList.add('hidden');
        mergeBtn.disabled = true;
        overwriteBtn.disabled = true;
        return;
      }
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!data || !data.pages || typeof data.pages !== 'object') {
          throw new Error('pages オブジェクトが見つかりません');
        }
        state.pendingImportData = data;
        const pageCount = Object.keys(data.pages).length;
        previewEl.textContent = '読み込み済み：' + file.name + '（' + pageCount + ' 記事）';
        previewEl.classList.remove('hidden');
        mergeBtn.disabled = false;
        overwriteBtn.disabled = false;
      } catch (err) {
        state.pendingImportData = null;
        previewEl.textContent = 'JSON解析エラー：' + (err.message || String(err));
        previewEl.classList.remove('hidden');
        mergeBtn.disabled = true;
        overwriteBtn.disabled = true;
      }
    });

    mergeBtn.addEventListener('click', async () => {
      if (!state.pendingImportData) return;
      try {
        const res = await api.importAll(state.pendingImportData, 'merge');
        state.meta = await api.getMeta();
        state.allPagesCache = null;
        state.selectedUrlHash = null;
        state.selectedPage = null;
        await refreshLibrary();
        renderSettings();
        showToast('マージ完了（' + res.pageCount + ' 記事を処理）');
      } catch (err) {
        showToast('インポート失敗：' + (err.message || String(err)));
      }
    });

    overwriteBtn.addEventListener('click', () => {
      if (!state.pendingImportData) return;
      confirmBar.classList.remove('hidden');
    });

    document.getElementById('import-overwrite-no').addEventListener('click', () => {
      confirmBar.classList.add('hidden');
    });

    document.getElementById('import-overwrite-yes').addEventListener('click', async () => {
      if (!state.pendingImportData) return;
      try {
        const res = await api.importAll(state.pendingImportData, 'overwrite');
        confirmBar.classList.add('hidden');
        state.meta = await api.getMeta();
        state.allPagesCache = null;
        state.selectedUrlHash = null;
        state.selectedPage = null;
        await refreshLibrary();
        renderSettings();
        showToast('完全上書き完了（' + res.pageCount + ' 記事）');
      } catch (err) {
        showToast('インポート失敗：' + (err.message || String(err)));
      }
    });

    document.getElementById('rebuild-meta-btn').addEventListener('click', async () => {
      state.meta = await api.rebuildMeta();
      state.allPagesCache = null;
      await refreshLibrary();
      showToast('記事一覧を最新の状態に更新しました');
    });

    // 手書き拡大・編集モーダルイベント
    const hwSvg = document.getElementById('hw-modal-svg');
    const hwBackdrop = document.getElementById('hw-modal-backdrop');
    const hwClearConfirm = document.getElementById('hw-clear-confirm');

    hwSvg.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      hwSvg.setPointerCapture(e.pointerId);
      const pt = hwClientToSvgPoint(e.clientX, e.clientY);
      if (!pt) return;
      hwEditor.isDown = true;
      if (hwEditor.tool === 'eraser') {
        hwEraseAt(pt.x, pt.y);
        return;
      }
      hwEditor.undoStack.push(deepClone(hwEditor.strokes));
      hwEditor.redoStack = [];
      const stroke = {
        id: genId('st'),
        tool: hwEditor.tool === 'marker' ? 'marker' : 'pen',
        color: hwEditor.tool === 'marker' ? '#FFEB3B' : hwEditor.color,
        width: hwEditor.tool === 'marker' ? 16 : hwEditor.width,
        opacity: hwEditor.tool === 'marker' ? 0.42 : 1.0,
        points: [Math.round(pt.x * 10) / 10, Math.round(pt.y * 10) / 10]
      };
      hwEditor.activeStroke = stroke;
      hwEditor.strokes.push(stroke);
      hwEditor.activePathEl = createStrokePathEl(stroke);
      if (hwEditor.activePathEl) hwSvg.appendChild(hwEditor.activePathEl);
      updateHwModalControls();
    });

    hwSvg.addEventListener('pointermove', (e) => {
      if (!hwEditor.isDown) return;
      const pt = hwClientToSvgPoint(e.clientX, e.clientY);
      if (!pt) return;
      if (hwEditor.tool === 'eraser') {
        hwEraseAt(pt.x, pt.y);
        return;
      }
      if (!hwEditor.activeStroke || !hwEditor.activePathEl) return;
      hwEditor.activeStroke.points.push(Math.round(pt.x * 10) / 10, Math.round(pt.y * 10) / 10);
      hwEditor.activePathEl.setAttribute('d', strokePointsToPathD(hwEditor.activeStroke.points));
    });

    const endHwStroke = (e) => {
      if (!hwEditor.isDown) return;
      hwEditor.isDown = false;
      hwEditor.activeStroke = null;
      hwEditor.activePathEl = null;
      if (e && hwSvg.hasPointerCapture && hwSvg.hasPointerCapture(e.pointerId)) {
        hwSvg.releasePointerCapture(e.pointerId);
      }
    };
    hwSvg.addEventListener('pointerup', endHwStroke);
    hwSvg.addEventListener('pointercancel', endHwStroke);

    document.querySelectorAll('.hw-tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        hwEditor.tool = btn.dataset.tool;
        if (hwEditor.tool !== 'pen') closeMgrColorOverlay();
        updateHwModalControls();
      });
    });

    document.querySelectorAll('.hw-width-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        hwEditor.tool = 'pen';
        hwEditor.width = Number(btn.dataset.width) || 4;
        updateHwModalControls();
      });
    });

    document.getElementById('hw-undo-btn').addEventListener('click', () => {
      if (hwEditor.undoStack.length === 0) return;
      hwEditor.redoStack.push(deepClone(hwEditor.strokes));
      hwEditor.strokes = hwEditor.undoStack.pop();
      renderHwModalCanvas();
      updateHwModalControls();
    });

    document.getElementById('hw-redo-btn').addEventListener('click', () => {
      if (hwEditor.redoStack.length === 0) return;
      hwEditor.undoStack.push(deepClone(hwEditor.strokes));
      hwEditor.strokes = hwEditor.redoStack.pop();
      renderHwModalCanvas();
      updateHwModalControls();
    });

    document.getElementById('hw-clear-btn').addEventListener('click', () => {
      hwClearConfirm.classList.toggle('hidden');
    });
    document.getElementById('hw-clear-no').addEventListener('click', () => {
      hwClearConfirm.classList.add('hidden');
    });
    document.getElementById('hw-clear-yes').addEventListener('click', () => {
      if (hwEditor.strokes.length > 0) {
        hwEditor.undoStack.push(deepClone(hwEditor.strokes));
        hwEditor.redoStack = [];
      }
      hwEditor.strokes = [];
      hwClearConfirm.classList.add('hidden');
      renderHwModalCanvas();
      updateHwModalControls();
    });

    document.getElementById('hw-modal-close').addEventListener('click', closeHandwritingEditor);
    document.getElementById('hw-cancel-btn').addEventListener('click', closeHandwritingEditor);
    hwBackdrop.addEventListener('click', (e) => {
      if (e.target === hwBackdrop) closeHandwritingEditor();
    });

    document.getElementById('hw-save-btn').addEventListener('click', async () => {
      const { pageData, ann } = hwEditor;
      if (!pageData || !ann) return;
      if (!ann.note) {
        ann.note = {
          activeTab: 'handwriting',
          paperColorId: (state.meta.settings && state.meta.settings.defaultPaperColorId) || 'paper-cream',
          pattern: (state.meta.settings && state.meta.settings.defaultPattern) || 'grid',
          text: { body: '' },
          handwriting: { strokes: [] }
        };
      }
      if (!ann.note.handwriting) ann.note.handwriting = { strokes: [] };
      ann.note.handwriting.strokes = hwEditor.strokes;
      ann.updatedAt = new Date().toISOString();
      const res = await api.savePage(pageData);
      state.meta = res.meta;
      state.allPagesCache = null;
      closeHandwritingEditor();
      await refreshLibrary();
      showToast('手書きメモを保存しました');
    });
  }

  function compareSemver(a, b) {
    const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length, 3);
    for (let i = 0; i < len; i++) {
      const va = pa[i] || 0;
      const vb = pb[i] || 0;
      if (va < vb) return -1;
      if (va > vb) return 1;
    }
    return 0;
  }

  function checkAndShowUpdateBanner() {
    const updateBanner = document.getElementById('update-banner');
    const updateText = document.getElementById('update-banner-text');
    const closeBtn = document.getElementById('update-banner-close');
    if (!updateBanner || !updateText) return;

    const latestMeta = document.querySelector('meta[name="gn-latest-version"]');
    const latestVer = latestMeta ? String(latestMeta.getAttribute('content') || '').trim() : '';
    const currentVer = state.bridgeInfo && state.bridgeInfo.version ? String(state.bridgeInfo.version).trim() : '';
    if (!state.connected || !latestVer || !currentVer) {
      updateBanner.classList.add('hidden');
      return;
    }

    const dismissKey = '__gn_dismissed_update_' + latestVer;
    try {
      if (sessionStorage.getItem(dismissKey) === '1') {
        updateBanner.classList.add('hidden');
        return;
      }
    } catch {}

    if (compareSemver(currentVer, latestVer) < 0) {
      updateText.textContent = '';
      const strong = document.createElement('strong');
      strong.textContent = '新しいバージョン（v' + latestVer + '）があります：';
      updateText.appendChild(strong);
      updateText.appendChild(document.createTextNode('現在お使いのバージョンは v' + currentVer + ' です。'));
      updateBanner.classList.remove('hidden');

      if (closeBtn && !closeBtn.dataset.wired) {
        closeBtn.dataset.wired = '1';
        closeBtn.addEventListener('click', () => {
          updateBanner.classList.add('hidden');
          try {
            sessionStorage.setItem(dismissKey, '1');
          } catch {}
        });
      }
    } else {
      updateBanner.classList.add('hidden');
    }
  }

  function updateConnectionUI() {
    const badge = document.getElementById('conn-badge');
    const banner = document.getElementById('offline-banner');
    if (state.connected) {
      badge.className = 'mgr-conn-badge ok';
      badge.textContent =
        'Userscript接続中' + (state.bridgeInfo && state.bridgeInfo.version ? ' (v' + state.bridgeInfo.version + ')' : '');
      banner.classList.add('hidden');
      checkAndShowUpdateBanner();
    } else {
      badge.className = 'mgr-conn-badge offline';
      badge.textContent = '拡張機能未接続（お試しデータ表示）';
      banner.classList.remove('hidden');
    }
  }

  // Userscript が後から起動した場合の READY 通知を受けて自動再接続
  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const msg = event.data;
    if (
      !msg ||
      typeof msg !== 'object' ||
      msg.channel !== BRIDGE_CHANNEL ||
      msg.direction !== 'event' ||
      msg.type !== 'READY'
    ) {
      return;
    }
    if (state.connected) return;
    state.connected = true;
    state.bridgeInfo = msg.payload || null;
    updateConnectionUI();
    state.allPagesCache = null;
    state.meta = await api.getMeta();
    await refreshLibrary();
    renderSettings();
  });

  async function init() {
    wireEvents();
    await api.ping();
    updateConnectionUI();

    state.meta = await api.getMeta();
    await refreshLibrary();
    renderSettings();
  }

  init();
})();
