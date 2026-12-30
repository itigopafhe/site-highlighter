import { getHighlightColor } from './state.js';
import { noteHasHandwriting } from './utils.js';

// =========================================================
// 記事側軽量一覧モーダル（マーカー / 付箋あり / 箇所指定付箋の判別 ＋ バージョン表示）
// =========================================================
export function createListModalController({
  state,
  shadow,
  buildInfo,
  onStartStickyPlaceMode,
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

    const placeBtn = document.createElement('button');
    placeBtn.className = 'gn-chip-btn active';
    placeBtn.textContent = '＋付箋を貼る';
    placeBtn.addEventListener('click', () => {
      state.isListOpen = false;
      listModal.classList.remove('open');
      onStartStickyPlaceMode();
    });
    controls.appendChild(placeBtn);

    const filters = [
      { id: 'all', label: 'すべて' },
      { id: 'sticky', label: '付箋あり' },
      { id: 'block', label: '箇所指定' }
    ];
    for (const f of filters) {
      const fb = document.createElement('button');
      fb.className = 'gn-chip-btn' + (state.listFilterType === f.id ? ' active' : '');
      fb.textContent = f.label;
      fb.addEventListener('click', () => {
        state.listFilterType = f.id;
        renderListModal();
      });
      controls.appendChild(fb);
    }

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
      if (state.listFilterType === 'sticky' && !ann.note) return false;
      if (state.listFilterType === 'block' && ann.targetType !== 'block') return false;
      if (state.listOnlyHw && !noteHasHandwriting(ann.note)) return false;
      return true;
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.style.fontSize = '12px';
      empty.style.color = '#6b7280';
      empty.style.padding = '12px';
      empty.textContent =
        '該当する注釈はありません。本文をマークするか、「＋付箋を貼る」から箇所指定付箋を追加できます。';
      itemsWrap.appendChild(empty);
    }

    for (const ann of filtered) {
      const item = document.createElement('button');
      item.className = 'gn-list-item';

      const metaRow = document.createElement('div');
      metaRow.className = 'gn-list-item-meta';

      if (ann.targetType === 'range' && ann.colorId) {
        const col = getHighlightColor(state, ann.colorId);
        const dot = document.createElement('span');
        dot.style.width = '10px';
        dot.style.height = '10px';
        dot.style.borderRadius = '50%';
        dot.style.backgroundColor = col.hex;
        dot.style.display = 'inline-block';
        metaRow.appendChild(dot);

        const pill = document.createElement('span');
        pill.className = 'gn-type-pill ' + (ann.note ? 'sticky' : 'marker');
        pill.textContent = ann.note ? '付箋あり' : 'マーカー';
        metaRow.appendChild(pill);

        const colLbl = document.createElement('span');
        colLbl.textContent = col.label;
        metaRow.appendChild(colLbl);
      } else if (ann.targetType === 'block') {
        const pill = document.createElement('span');
        pill.className = 'gn-type-pill block';
        pill.textContent = '箇所指定付箋';
        metaRow.appendChild(pill);
      } else {
        const pill = document.createElement('span');
        pill.className = 'gn-type-pill block';
        pill.textContent = '付箋';
        metaRow.appendChild(pill);
      }

      if (noteHasHandwriting(ann.note)) {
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
