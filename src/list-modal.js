import { getHighlightColor } from './state.js';
import { noteHasHandwriting } from './utils.js';

const LIST_FILTERS = [
  { id: 'all', label: 'すべて' },
  { id: 'marker', label: 'マーカー' },
  { id: 'sticky', label: '付箋' },
  { id: 'handwriting', label: '手書き' }
];

// =========================================================
// 記事側軽量一覧モーダル（排他4択フィルタ・作成導線は下部バーへ一本化）
// =========================================================
export function createListModalController({
  state,
  shadow,
  buildInfo,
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
    closeBtn.setAttribute('aria-label', '閉じる');
    closeBtn.addEventListener('click', () => {
      state.isListOpen = false;
      listModal.classList.remove('open');
    });
    head.appendChild(closeBtn);
    listModal.appendChild(head);

    // 排他4択フィルタ（1行セグメント配置）
    const controls = document.createElement('div');
    controls.className = 'gn-list-controls';

    const filterSeg = document.createElement('div');
    filterSeg.className = 'gn-list-filter-seg';

    for (const f of LIST_FILTERS) {
      const fb = document.createElement('button');
      fb.type = 'button';
      fb.className = 'gn-list-filter-btn' + (state.listFilterType === f.id ? ' active' : '');
      fb.textContent = f.label;
      fb.setAttribute('aria-pressed', state.listFilterType === f.id ? 'true' : 'false');
      fb.addEventListener('click', () => {
        state.listFilterType = f.id;
        renderListModal();
      });
      filterSeg.appendChild(fb);
    }

    controls.appendChild(filterSeg);
    listModal.appendChild(controls);

    const itemsWrap = document.createElement('div');
    itemsWrap.className = 'gn-list-items';

    const totalCount = state.pageData.annotations.length;
    const filtered = state.pageData.annotations.filter((ann) => {
      if (state.listFilterType === 'marker') {
        return ann.targetType === 'range' && Boolean(ann.colorId);
      }
      if (state.listFilterType === 'sticky') {
        return Boolean(ann.note);
      }
      if (state.listFilterType === 'handwriting') {
        return noteHasHandwriting(ann.note);
      }
      return true;
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.style.fontSize = '12px';
      empty.style.color = '#6b7280';
      empty.style.padding = '12px';
      empty.textContent =
        totalCount === 0
          ? '注釈はまだありません。下のツールバーの『マーカー』や『付箋』から追加できます。'
          : '選択中のフィルタに該当する注釈はありません。';
      itemsWrap.appendChild(empty);
    }

    for (const ann of filtered) {
      const item = document.createElement('button');
      item.className = 'gn-list-item';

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
