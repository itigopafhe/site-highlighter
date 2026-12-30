# site-highlighter

GoodNotes風の独立レイヤー Web マーカー＆正方形フローティング付箋（iPhone / iPad Safari Userscripts 対応）。

## ディレクトリ構成

```text
.
├── 1.js                      # 元の参照用試作コード（無変更で保持）
├── package.json              # ゼロ依存ビルドスクリプト定義
├── scripts/
│   └── build.mjs             # Node.js標準モジュールのみで動作するビルドスクリプト
├── src/
│   ├── constants.js          # 定数・デフォルトパレット定義
│   ├── utils.js              # URL正規化・ハッシュ・ID・色変換
│   ├── state.js              # アプリケーション状態管理
│   ├── storage.js            # GM API / localStorage フォールバック永続化
│   ├── styles.js             # Shadow DOM 用スタイル
│   ├── highlight.js          # CSS Custom Highlight API 描画・アンカー・バッジ
│   ├── handwriting.js        # 500x500 SVG 手書きパッド・ペン自動検知
│   ├── card-ui.js            # 正方形フローティング付箋カードUI
│   ├── list-modal.js         # 一覧モーダル（バージョン・ビルド時刻表示）
│   └── main.js               # エントリポイント・選択退避・イベント結線
├── dist/
│   └── gn-sticky.user.js     # Userscripts 拡張機能用の単一ファイル（自動生成）
└── docs/
    ├── SPEC.md               # 仕様書
    ├── index.html            # GitHub Pages 実機テスト用ページ
    └── gn-sticky.bundle.js   # テスト用HTMLから読み込むバンドル（自動生成）
```

## ビルド手順

Node.js 18 以上があれば外部パッケージのインストール不要でビルドできます。

```bash
npm run build
```

実行すると以下2ファイルが自動生成され、`package.json` のバージョン番号とビルド時刻（JST）が埋め込まれます。

- `dist/gn-sticky.user.js`：Userscripts 用のメタデータヘッダ付き単一ファイル
- `docs/gn-sticky.bundle.js`：`docs/index.html` から直接読み込むテスト用スクリプト

## GitHub Pages での実機テスト方法

1. リポジトリの **Settings → Pages** で、Source を **Deploy from a branch**、Branch を `main` / フォルダを `/docs` に設定します。
2. 公開URL（`https://itigopafhe.github.io/site-highlighter/`）を iPhone / iPad の Safari で開きます。
3. 右端の「付箋」ボタンから下部バーを開き、「一覧」モーダル上部の `v0.1.1 · YYYY-MM-DD HH:mm JST` 表示で最新版が読み込まれているか確認します。
4. テストデータを初期化したい場合は、ページ上部の「localStorage をリセット」ボタンを使用します。

## Userscripts での利用

ビルド後の `dist/gn-sticky.user.js` を Safari の Userscripts 拡張機能フォルダへ配置すると、一般の Web ページ上で動作します（GM API 利用時は拡張機能ストレージ、非対応環境では `localStorage` へ自動フォールバックします）。