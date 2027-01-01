// =========================================================
// Shadow DOM 用スタイル定義（v0.2）
// =========================================================
export const UI_STYLES = `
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
