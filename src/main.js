import { createAnchorFromRange, createBlockAnchor, findClosestBlockElement } from './anchor.js';
import { isManagerPage, startBridgeListener } from './bridge.js';
import { createCardController } from './card-ui.js';
import { JUMP_KEY, SELECTION_CACHE_TTL_MS } from './constants.js';
import {
  buildRangeBetweenCarets,
  caretFromPoint,
  createHighlightRenderer,
  hitTestAnnotations,
  supportsCustomHighlights
} from './highlight.js';
import { createListModalController } from './list-modal.js';
import { createPopoverController } from './popover.js';
import { createAppState } from './state.js';
import { loadMeta, loadPageData, savePageAndSyncMeta, storageGet, storageSet } from './storage.js';
import { UI_STYLES } from './styles.js';
import { createEmptyNote, genId } from './utils.js';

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
