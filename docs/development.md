[← README](../README.md)

# 開発

## 起動

[Node.js](https://nodejs.org/) 22 以上が要る。

```
npm install
npm run dev     # http://localhost:5173
npx vitest      # テスト
```

### デスクトップ版（Windows）

同じコードを [Tauri](https://tauri.app/) v2 で包み、Windows のアプリとして動かす。Web 版の起動・ビルドはそのまま使える。

前提（一度だけ入れる）:

| 入れるもの | 確かめ方 |
|---|---|
| Rust（stable、`x86_64-pc-windows-msvc`。[rustup](https://rustup.rs/) で入れる） | `rustc --version` |
| Visual Studio Build Tools（「C++ によるデスクトップ開発」。MSVC と Windows SDK） | Rust のビルドが通る |
| WebView2 ランタイム（Windows 10 / 11 には入っている） | 「アプリと機能」に Microsoft Edge WebView2 Runtime がある |

```
npm install
npm run tauri dev     # 開発用のウィンドウで開く（Vite の dev サーバーを起動してつなぐ。Rust の変更も自動でビルドし直す）
npm run tauri build   # リリース版とインストーラーを作る（署名はしない）
```

- アイコンの元の絵は `public/icon.svg`（Web 版のタブにもこれを使う）。変えたら `npx tauri icon public/icon.svg` で `src-tauri/icons/` を作り直す（一緒にできる `android/`・`ios/` などは使わないので入れない）。
- `npm run tauri dev` は 5173 番のポートを使う（ウィンドウがこの番号を待つため、使われていれば止まる。先に動いている `npm run dev` などを止める）。
  Web 版の `npm run dev` は今までどおり、5173 が使われていれば次の番号で起動する。
- 初回は Rust の依存を取ってくるので数分かかる（2回目からは変更した分だけ）。`npm run tauri build` の初回は、インストーラーを作る道具（NSIS）も取ってくる。
- できるもの（`src-tauri/target/release/`）: `slide-studio.exe`（そのまま動く）、`bundle/nsis/Slide Studio_<版>_x64-setup.exe`（インストーラー。管理者権限なしで、使っている人だけに入る）。
- デスクトップ版だけの動き（`src/platform/`）:
  - ウィンドウのタイトルに未保存の印（●）とファイル名と、アプリの版を出す（例: `● deck.html - Slide Studio 0.1.1`）。
    版は `package.json` の `version` をビルドのときに埋め込む（`platform/index.ts` が import する。Tauri もアプリの版を同じ `package.json` から読むので、インストールした版と一致する。
    Tauri の `getVersion` は使わない。問い合わせの権限 `core:app:allow-version` を足さずに済み、起動した瞬間から版の付いたタイトルを出せるため）。
    Web 版のタブのタイトルには版を出さない（今までどおり `deck.html - Slide Studio`。Web 版は開くたびに最新が読まれ、版を確かめる場面が無いため）。
  - 保存していない変更があるとき、ウィンドウを閉じる前に確かめる（キャンセルで閉じない）。
  - 開く・保存・書き出しは Windows の「開く」「名前を付けて保存」の画面で選ぶ。開いたファイルの隣の `images/` は、そのまま読み書きする
    （「フォルダへのアクセスを許可」のボタンと、ブラウザの英語の許可の画面は出ない）。保存では `images/` が無ければ作る。
  - 確かめる・知らせる画面は、タイトルが「Slide Studio」、ボタンが「OK」「キャンセル」のアプリの画面で出る。
  - アプリが読み書きできるのは、その画面で選んだファイルと、その隣の `images/` だけ（ほかの場所は断る）。
- Web 版（ブラウザ）の開く・保存・images/ の読み書きは今までどおり（File System Access API。無ければファイル選択とダウンロード）。

## リリースの手順

`v` で始まるタグを push すると、GitHub Actions（`.github/workflows/release.yml`）がインストーラーを作って署名し、Release の**下書き**に付ける。
利用者に届くのは、下書きを公開してから。

1. 版を上げて（`npm version 0.2.0 --no-git-tag-version`）、PR で main に入れる。版を書く場所は `package.json` だけ。
   最初のリリースは、今の版のまま `v0.1.0` でよい（この手順は飛ばす）。
2. 手元の main を最新にしてから（`git switch main` → `git pull`）、その先頭に同じ版のタグを付けて push する（`git tag v0.2.0` → `git push origin v0.2.0`）。
   タグと版が違う・main に入っていない・署名の秘密が空のときは、ビルドの前に止まる。
3. できた下書きに、`slide-studio_0.2.0_x64-setup.exe`・`.sig`・`latest.json` の3つがあることを見て、説明を書いて公開する。
   「プレリリース」には**しない**（`releases/latest` がその版を指さず、更新が届かない）。添付の名前も変えない（GitHub は空白などを別の文字に置き換えるので、`latest.json` の URL に合わせて空白の無い名前にしてある）。

途中で失敗したとき（まだ公開していない版だけ。公開した版のタグは消さず、次の版を出す）:

- タグを間違えた・直しが要る: タグを消し（`git push origin :refs/tags/v0.2.0` → `git tag -d v0.2.0`）、main を直してから付け直す。
- 下書きが残っている: GitHub の Releases でその下書きを消してから、Actions の画面で「Re-run」を押すか、タグを付け直す（同じ版の Release があると止まる）。

更新の署名には、GitHub の Secrets の `TAURI_SIGNING_PRIVATE_KEY`（秘密の鍵）と `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`（そのパスワード）を使う。
Secrets に入れた値は後から読み出せないので、**鍵とパスワードの両方の控え**を安全な所に取っておく。どちらかをなくすと、入れてもらったアプリに更新を届けられなくなる。

## 第三者のライセンスの一覧

```
npm run licenses
```

`src-tauri/THIRD-PARTY-LICENSES.txt` に、Windows 版に入っている第三者の部品の名前・版・ライセンス・入手先と、著作権表示とライセンスの全文を書く（Rust と、取ってきた npm・crate の依存が要る）。
インストーラーがこのファイルをインストール先のフォルダの直下（`slide-studio.exe` の隣）に置く（`src-tauri/tauri.conf.json` の `bundle.resources`）。

- 載せるもの: npm の本番の依存（推移的なものも）と、Vite がビルドで入れる小さな部品、`x86_64-pc-windows-msvc` の `slide-studio.exe` に入る crate（`cargo tree -e normal`）、
  パッケージの管理の外の同梱物（Rust の標準ライブラリ・WebView2 の読み込み部品・NSIS・nsis_tauri_utils。`scripts/third-party-licenses.mjs` の `COMPONENTS_OUTSIDE_PACKAGE_MANAGERS`）。
- **作り直すとき**: `package.json`・`package-lock.json`・`src-tauri/Cargo.toml`・`Cargo.lock` を変えたとき（依存の追加・更新）。できたファイルも一緒にコミットする。
  忘れると `npm test` が落ちる（Rust を使わずに、依存の指紋で比べる）。リリースでは `release.yml` が作り直して比べ、違えば止まる。
- 部品の中にライセンスの全文が無い、または許していないライセンス（`ALLOWED_LICENSES` の外）が入ると、作れずに部品の名前を出して止まる。
  パッケージの管理の外の同梱物（`COMPONENTS_OUTSIDE_PACKAGE_MANAGERS`）はこの判定の例外で、人が確かめて載せる（NSIS の LZMA の部分の CPL-1.0 もここに入る）。
  全文が無いときは、確かめた全文を出どころの URL つきで `scripts/third-party-licenses/<npm か cargo>/<名前>@<版>.txt` に置く（名前の `/` は `+`）。
- `@tauri-apps/cli` か `webview2-com-sys` の版が変わると、同梱物を確かめ直すまで `npm test` が落ちる（NSIS と WebView2 の版は、この2つで決まる）。
  確かめたら `scripts/third-party-licenses/bundled/` と `COMPONENTS_OUTSIDE_PACKAGE_MANAGERS` を直す。
- 画面のコードが import してよい部品は、`package.json` の `dependencies` と `BUNDLED_FROM_DEV_DEPENDENCIES_BY_BUILD` のものだけ（`devDependencies` の部品は一覧に載らないので、テストが落ちる）。
- 調べて載せなかったもの:
  - WebView2 の NuGet パッケージ（Microsoft.Web.WebView2 1.0.3800.47）の `NOTICE.txt`（Antlr3.Runtime）。パッケージの中の道具 `tools/wv2winrt/wv2winrt.exe` のためのものと判断した。アプリに入るのは `WebView2LoaderStatic.lib` だけ（出どころ: https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3800.47 のパッケージの中身）。
  - MSVC の実行用の部品（C ランタイム）。tauri-build が静的にリンクする（tauri-build 2.7.6 の `static_vcruntime`）。利用者への表示が要るかは、はっきりしない（出どころ: https://learn.microsoft.com/visualstudio/releases/2022/redistribution 。条件は Visual Studio のライセンス条項にあるとだけ書かれている）。

## README の画像を作り直す

```
npm run media
```

`docs/images/` の `hero.png` と `demo.gif` を、実際のアプリの画面から作り直す（15 秒ほど）。PC に入っている Edge か Chrome を裏で使うので、ウィンドウは開かない。
**見た目・ツールバー・見本の資料・アイコンを変えたら実行し、できた画像も一緒にコミットする。**

| 変えたいもの | 直す所 |
|---|---|
| 写っている資料 | `examples/showcase/deck.html` |
| 表紙の画像の配置と言葉 | `scripts/media/hero.html` |
| GIF の中の動き | `scripts/media/demo.mjs` |

表紙のコードは見本の資料から、GIF の下のコードは動いているアプリの中身から、その場で取り出している。GIF のカーソルと下のコードの帯は説明のために重ねたもので、アプリの画面には出ない。

## 構成

```
src/
  app/            ← TEA の中核（React に依存しない、テストあり）
    model.ts        Model（アプリの状態）
    msg.ts          Msg（起こりうる出来事）
    update.ts       update(model, msg) → model、元に戻す／やり直し
    store.ts        Model を保持して dispatch を受ける（Zustand）
    windowTitle.ts  ウィンドウのタイトルの文字（● とファイル名とアプリの名前を並べる。版を付けるのは platform）
  model/          ← ファイル形式と Deck の操作（React に依存しない、テストあり）
    types.ts        データ構造
    parse.ts        HTML → Deck
    serialize.ts    Deck → HTML（保存用）
    render.ts       Slide → 表示用 HTML（位置を解決して絶対配置にする）
    commands.ts     編集操作（古い Deck → 新しい Deck）
    geometry.ts     リサイズなどの位置計算
    images.ts       images/ の画像パスの判定・使っている画像の一覧
  plugin-api/     ← プラグインに公開する API（docs/plugins.md）
    index.ts        型・関数・API_VERSION・外部プラグインに渡す api
    react.tsx       React で書いた部品をプラグインの部品にする橋渡し（reactView）
  plugins/        ← 個々の機能（土台を触らずに足せる。AGENTS.md「プラグインの足し方」）
    host.ts         プラグインホスト（実行時の登録・有効／無効、Msg とキーの振り分け）
    builtin.ts      同梱のプラグインの一覧（起動時に登録する）
    shapes/         図形・テキストボックスの挿入（プラグインの手本）
    images/         画像の挿入（ファイル選択・貼り付け・ドラッグ&ドロップ）
    slideshow/      発表用 HTML の書き出し（書き出しの形式の手本。player.js が書き出した HTML の中で動く）
    arrange/        配置（選んだ要素をスライドの端や中央にそろえる・重なり順を変える）
    table/          表の挿入（行と列の数をます目で選ぶ）
    format/         書式（文字の大きさ・太字・斜体・揃え・文字の色・塗りを style に書く）
    search/         検索と置換（すべてのスライドの要素の文字と発表者ノート）
    clipboard/      要素のコピー・切り取り・貼り付け
  io/             ← ファイルの読み書き（Elm でいう Cmd）
    fileAccess.ts        ファイルの読み書きの形（FileAccess。開く・images/ を読む・保存・書き出し）
    file.ts              platform が選んだ FileAccess の関数を同じ名前で出すだけ
    file.browser.ts      ブラウザ版の FileAccess。File System Access API（無ければ input / ダウンロード）。images/ の読み書きも
    images.ts            画像のハッシュ・表示用の Blob URL・埋め込み用の data URI
    commands.ts          開く・保存の手順（終わったら Msg を送る）
    plugins.ts           外部プラグインの読み込み（ファイル・URL から import()）
  platform/       ← ブラウザ版とデスクトップ版（Tauri）で違うところだけ（起動時に1回選ぶ）
    index.ts             isTauri() で browser / desktop のどちらかを選んで platform として渡す。デスクトップ版には package.json の版を渡す
    types.ts             Platform の形（files・ask・tell・タイトルとそこに出すアプリの名前・閉じる前の確認）
    appName.ts           アプリの名前（タイトルとダイアログに出す）。デスクトップ版はタイトルで後ろに版を付ける
    browser.ts           document.title と beforeunload・window.confirm と alert・io/file.browser.ts（今までどおり）
    desktop.ts           ウィンドウのタイトルと、閉じる前の確認（@tauri-apps/api）。確かめる・知らせるは dialog の画面
    desktopFiles.ts      デスクトップ版の FileAccess（開く・保存はネイティブの画面、読み書きは fs。開いたファイルの隣の images/）
    desktopPaths.ts      \ と / の両方を扱うパスの道具
    desktopFileApis.ts   本物の dialog・fs・Rust のコマンドへのつなぎ（テストでは偽物に差し替える）
    desktopDialogs.ts    本物の dialog の ask・message へのつなぎ
  hooks/          ← DOM の出来事を Msg に変える
    useKeyboard.ts       キー入力
    useUnsavedGuard.ts   未保存の表示と、閉じるときの確認
    useBoxMeasurement.ts 描画後の要素位置の測定
    useTextEditing.ts    テキスト編集（contentEditable）
    useElementSize.ts    領域の大きさ
    usePlugins.ts        プラグインの一覧を読む
  components/     ← 画面部品（Model を読んで描画し、Msg を送る）
    Toolbar.tsx        開く・元に戻す・やり直し
    ExportButtons.tsx  プラグインの書き出しの形式ごとのボタン（保存先を選んで書き出す）
    IconButton.tsx     アイコンだけのボタン（説明はツールチップ）
    PluginSlot.tsx     プラグインの部品を置く場所（mount / unmount を呼ぶ）
    PluginManager.tsx  プラグインの一覧（有効／無効・読み込み）
    ThumbnailList.tsx  スライド一覧
    Stage.tsx          中央の作業領域
    EditorCanvas.tsx   キャンバス（プロキシ・選択枠）
    SelectionFrame.tsx 選択枠とリサイズ用ハンドル
    SlideView.tsx      スライドを Shadow DOM 内に縮小表示
  App.tsx         ← 画面全体の配置
examples/         ← 見本（sticky-note: 外部プラグインの付箋、showcase: 見本の資料）
scripts/          ← 変換せずに node で動かす道具（リリース、PR の本文の検査、README の画像）
src-tauri/        ← デスクトップ版（Tauri v2）の Rust 側と設定
  tauri.conf.json      ウィンドウ・ビルドの設定（dev は http://localhost:5173、build は dist/）
  capabilities/        Web 側から呼べる Tauri の機能（権限）。使うものだけを足す
  src/                 起動するだけの Rust（ロジックは書かない）
```

データの流れ（Elm の TEA と同じ）: 操作 → **Msg** → **update** → **Model** → 画面
