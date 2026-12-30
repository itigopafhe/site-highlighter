# site-highlighter

GoodNotes風の独立レイヤー Web マーカー＆正方形フローティング付箋（v0.2 / iPhone・iPad Safari Userscripts 対応）。

## ディレクトリ構成

```text
.
├── 1.js                      # 元の参照用試作コード（無変更で保持）
├── package.json              # ゼロ依存ビルドスクリプト定義（v0.2.0）
├── scripts/
│   └── build.mjs             # Node.js標準モジュールのみのビルド＆キャッシュクエリ更新
├── src/
│   ├── constants.js          # 定数・デフォルトパレット・ブロックセレクタ
│   ├── utils.js              # URL正規化・ハッシュ・ID・色変換・note生成
│   ├── state.js              # アプリケーション状態管理
│   ├── storage.js            # GM API / localStorage フォールバック・エクスポート/インポート
│   ├── bridge.js             # 管理サイト向け postMessage ブリッジ応答（オリジン厳格制限）
│   ├── styles.js             # Shadow DOM 用スタイル
│   ├── anchor.js             # テキスト範囲アンカー＆段落ブロックアンカー
│   ├── highlight.js          # CSS Custom Highlight API 描画・右端クランプ＆縦ずらしバッジ
│   ├── handwriting.js        # 500x500 SVG 手書きパッド・ペン自動検知
│   ├── popover.js            # マーカータップ時の1行ミニポップオーバー・削除ガード
│   ├── card-ui.js            # 正方形フローティング付箋カードUI
│   ├── list-modal.js         # 一覧モーダル（キーワード検索・OR複数選択フィルタ・管理サイト導線）
│   └── main.js               # エントリポイント・3区画バー・付箋配置モード
├── dist/
│   └── gn-sticky.user.js     # Userscripts 拡張機能用の単一ファイル（自動生成）
└── docs/
    ├── SPEC.md               # 仕様書（v0.2 ＋ フェーズ2統合版）
    ├── index.html            # GitHub Pages 実機テスト用ページ（?v=クエリ自動更新）
    ├── manager.html          # 管理用サイト（ライブラリ［横断検索統合］ / 設定・保全）
    ├── manager.css           # 管理用サイト用スタイル
    ├── manager.js            # 管理用サイト用ロジック（ブリッジ接続＋localStorageフォールバック）
    └── gn-sticky.bundle.js   # テスト用HTMLから読み込むバンドル（自動生成）
```

## ビルド手順

Node.js 18 以上があれば外部パッケージのインストール不要でビルドできます。

```bash
npm run build
```

実行すると以下が自動生成・更新され、`package.json` のバージョン番号とビルド時刻（JST）が埋め込まれます。

- `dist/gn-sticky.user.js`：Userscripts 用のメタデータヘッダ付き単一ファイル（`@match https://itigopafhe.github.io/*`、`GM.deleteValue`、`GM.listValues` 付与）
- `docs/gn-sticky.bundle.js`：`docs/index.html` から直接読み込むテスト用スクリプト
- `docs/index.html`：`gn-sticky.bundle.js?v=...` のキャッシュ回避クエリを自動更新
- `docs/manager.html`：`manager.css?v=...` / `manager.js?v=...` のキャッシュ回避クエリを自動更新

## GitHub Pages での実機テスト方法

1. リポジトリの **Settings → Pages** で、Source を **Deploy from a branch**、Branch を `main` / フォルダを `/docs` に設定します。
2. 公開URL（`https://itigopafhe.github.io/site-highlighter/`）を iPhone / iPad の Safari で開きます。
3. 管理用サイトは `https://itigopafhe.github.io/site-highlighter/manager.html` から開けます（テストページ上部または記事側「一覧」モーダルの「管理サイトを開く」リンクから遷移可能）。
4. 右端の「ノート」ボタンから下部バーを開き、「一覧」モーダル上部の `v0.2.0 · YYYY-MM-DD HH:mm JST` 表示で最新版が読み込まれているか確認します。

## Userscripts での利用

ビルド後の `dist/gn-sticky.user.js` を Safari の Userscripts 拡張機能フォルダへ配置すると、一般の Web ページ上で動作します。管理用サイト（`manager.html`）を開いたときは記事用UIを起動せず、ブリッジ応答モードで動作します。