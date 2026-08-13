# TwiVideo Swipe

X動画ランキングを、スマートフォンで上方向にスワイプしながら1画面1本で連続視聴する個人用の静的Webサイトです。黒背景・自動再生・初期ミュートで、表示中の動画だけを再生します。

公開先（GitHub Pages）: <https://kentominaga.github.io/twivideo-swipe/>

## 構成

- `index.html` / `styles.css` / `app.js`: 依存なしのフロントエンド
- `data/feed-*.json`: 今日・3日間・週間のランキングスナップショット
- `scripts/update-feed.mjs`: robots.txtを確認して許可されたHTMLだけを低頻度で取得
- `.github/workflows/update-feed.yml`: 4時間ごとのJSON更新
- `.github/workflows/pages.yml`: GitHub Pagesへのデプロイ

## 動画の読込

全カードのDOMは軽量なまま作成し、動画の`src`は現在位置と前後1本にだけ設定します。画面外へ離れた動画は停止して`src`も外すため、ランキングが数十件あっても通信量とメモリを抑えられます。再生できない動画はカード内にエラーを表示し、そのまま次へスワイプできます。

## データ取得と遵守事項

2026-08-13時点で、TWIVIDEOのランキングは「24時間」「3日間」「1週間」の3区分です。ランキング画面は、JavaScriptから`/templates/view_lists.php`を呼び出して一覧を表示します。各項目の`/api/video.php?id=...`は`video.twimg.com`へ、`/api/link.php?id=...`は元のX投稿へリダイレクトします。

同サイトのrobots.txtは`/api/`と`/templates/view_lists.php`をDisallowしています。そのため定期更新スクリプトはこれらを取得せず、許可されたランキングページのサーバーHTMLだけを確認します。現在のサーバーHTMLに一覧が含まれない場合は、既存の有効なJSONを上書きせず、理由をActionsログへ明示します。初期JSONは通常のブラウザーでランキングを確認した際の50件のスナップショットです。元サイトに残っている下位読込用コードはrobots.txtで拒否された経路を使うため、自動取得対象には含めません。

視聴時は現在位置の前後だけ、元サイトが通常の閲覧者向けに提示している動画リダイレクトURLへアクセスします。動画ファイルや投稿本文はこのリポジトリへ保存しません。投稿者名と本文は許可された一覧HTMLから取得できないため空欄で、UI上も非表示です。権利は各投稿者・権利者に帰属し、削除済みURLは再生エラーとして扱います。

自動更新を完全に有効化するには、TWIVIDEO運営者から該当エンドポイントの自動取得許可を得るか、運営者提供の公開フィードが必要です。

## ローカル確認

```sh
npm run check
npm test
npm run update-feed
python -m http.server 4173
```

`http://localhost:4173/`を開きます。`file://`ではJSONを取得できないため、必ずローカルHTTPサーバー経由で確認してください。
