import { getHighlightColor } from './state.js';
import { noteHasContent } from './utils.js';

// =========================================================
// マーカータップ時の1行ミニポップオーバー（画面端クランプ・上下自動折り返し・削除ガード）
// =========================================================
export function createPopoverController({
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
