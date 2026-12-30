import { createCardController } from './card-ui.js';
import { JUMP_KEY, SELECTION_CACHE_TTL_MS } from './constants.js';
import {
  buildRangeBetweenCarets,
  caretFromPoint,
  createAnchorFromRange,
  createHighlightRenderer,
  hitTestAnnotations,
  supportsCustomHighlights
} from './highlight.js';
import { createListModalController } from './list-modal.js';
import { createAppState } from './state.js';
import { loadMeta, loadPageData, savePageAndSyncMeta, storageGet, storageSet } from './storage.js';
import { UI_STYLES } from './styles.js';
import { genId } from './utils.js';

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
