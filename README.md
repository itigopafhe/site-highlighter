# Site Highlighter — Web記事に、マーカーと付箋を。

**Site Highlighter** は、読んでいるWeb記事にレイアウトを崩さずマーカーを引き、テキストメモや手書きメモの付箋を貼れる無料のユーザースクリプトです。  
**iPhone・iPad（Safari / Apple Pencil）** と **PC（Chrome / Edge / Firefox / Mac Safari）** の両方に対応し、データはすべて端末内だけに保存されます。

> A free, privacy-first, GoodNotes-style web highlighter and floating sticky notes tool (text + SVG handwriting) for iPhone/iPad Safari and desktop browsers (Chrome, Edge, Firefox, Mac Safari). Zero external dependencies; all notes stay strictly on your device.

## 公開ページ / Links

- **トップ・使い方・デモ**：https://itigopafhe.github.io/site-highlighter/
- **メモの一覧・整理**：https://itigopafhe.github.io/site-highlighter/manager.html
- **更新情報・ご要望**：https://itigopafhe.github.io/site-highlighter/updates.html
- **プライバシーポリシー**：https://itigopafhe.github.io/site-highlighter/privacy.html
- **スクリプト直接インストール**：https://itigopafhe.github.io/site-highlighter/gn-sticky.user.js

## 主な機能

- **独立レイヤーのWebマーカー**：元のページの構造を壊さずに複数色のハイライトを描画
- **テキスト付箋**：文字サイズ（小・中・大）、フォント（4種）、3段階カラーUI、URLリンク、記事をまたいだメモリンクに対応
- **手書き付箋**：Apple Pencil 自動検知、モノトーンアイコンの手書きバー（ペン・蛍光ペン・消しゴム・太さ3段階・戻す／進む・3段階カラーUI）
- **自由リサイズ**：付箋右下の角をドラッグして幅を自由に調整
- **PC向け操作**：マウス選択で即表示されるクイックマーカーバー、キーボードショートカット（`Esc` / `Ctrl + Enter` / `Ctrl + Z` / `Alt + M`）
- **一覧・整理ページ**：全記事の横断検索、OR複数選択フィルタ、手書きの拡大編集、パレット設定、JSONバックアップ＆復元、更新通知

## 開発・ビルド手順

Node.js 18 以上があれば、外部パッケージのインストール不要でビルドできます。

```bash
# 通常ビルド（package.json の現バージョンで出力）
npm run build

# リリースビルド（patch バージョンを自動繰り上げ＋全ページ表記を同期）
npm run release
```

### ディレクトリ構成

```text
.
├── 1.js                      # 初期プロトタイプ（参照用・無変更）
├── package.json              # ゼロ依存ビルド・リリーススクリプト定義
├── scripts/build.mjs         # バンドル生成・バージョン同期・キャッシュクエリ更新
├── src/                      # 機能別 ES Modules（constants, storage, bridge, color-picker, handwriting, card-ui, popover, list-modal, main 等）
├── dist/gn-sticky.user.js    # 生成済み Userscript
└── docs/                     # GitHub Pages 公開ディレクトリ（index.html, manager.html, updates.html, privacy.html, llms.txt, sitemap.xml 等）
```
