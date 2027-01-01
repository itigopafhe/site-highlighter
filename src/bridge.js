import {
  deletePageAndSyncMeta,
  exportAllData,
  getStorageMode,
  importAllData,
  loadMeta,
  loadPageDataByHash,
  rebuildMetaFromPages,
  saveMeta,
  savePageAndSyncMeta,
  setJumpIntent
} from './storage.js';

export const BRIDGE_CHANNEL = 'gn-sticky-bridge';

// 許可オリジン：GitHub Pages および ローカル開発サーバーのみ
export function isAllowedBridgeOrigin(origin) {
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

export function isManagerPage() {
  if (document.querySelector('meta[name="gn-manager-app"]')) return true;
  const path = (location.pathname || '').toLowerCase();
  return path.endsWith('/manager.html') || path.endsWith('/manager');
}

export function startBridgeListener(buildInfo) {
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
