# Slide Studio

HTML で書けて（AI が編集しやすい）、PowerPoint のように GUI で直せるスライドエディタ。

## 起動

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

- `npm run tauri dev` は 5173 番のポートを使う（ウィンドウがこの番号を待つため、使われていれば止まる。先に動いている `npm run dev` などを止める）。
  Web 版の `npm run dev` は今までどおり、5173 が使われていれば次の番号で起動する。
- 初回は Rust の依存を取ってくるので数分かかる（2回目からは変更した分だけ）。`npm run tauri build` の初回は、インストーラーを作る道具（NSIS・WiX）も取ってくる。
- できるもの（`src-tauri/target/release/`）: `slide-studio.exe`（そのまま動く）、`bundle/nsis/slide-studio_<版>_x64-setup.exe`（インストーラー）、`bundle/msi/slide-studio_<版>_x64_en-US.msi`。
- デスクトップ版だけの動き（`src/platform/`）:
  - ウィンドウのタイトルに未保存の印（●）とファイル名を出す。保存していない変更があるとき、ウィンドウを閉じる前に確かめる（キャンセルで閉じない）。
  - 開く・保存・書き出しは Windows の「開く」「名前を付けて保存」の画面で選ぶ。開いたファイルの隣の `images/` は、そのまま読み書きする
    （「フォルダへのアクセスを許可」のボタンと、ブラウザの英語の許可の画面は出ない）。保存では `images/` が無ければ作る。
  - 確かめる・知らせる画面は、タイトルが「Slide Studio」、ボタンが「OK」「キャンセル」のアプリの画面で出る。
  - アプリが読み書きできるのは、その画面で選んだファイルと、その隣の `images/` だけ（ほかの場所は断る）。
- Web 版（ブラウザ）の開く・保存・images/ の読み書きは今までどおり（File System Access API。無ければファイル選択とダウンロード）。

## ファイル形式（deck.html）

| 書き方 | 意味 |
|---|---|
| `<meta name="slide-size" content="1920x1080">` | スライドの大きさ |
| `<style>` | テーマ CSS |
| `<template data-layout="名前">` | レイアウト（マスター）。中の `data-ph` がプレースホルダー |
| `<section data-layout="名前">` | スライド1枚 |
| `<div data-ph="title">` | プレースホルダー。位置はレイアウトから継承し、`style` に書いた分だけ上書き |
| `<div data-el style="left:..px; top:..px; width:..px; height:..px">` | 自由配置の要素 |
| `<div data-el data-shape="rect">` / `"ellipse"` / `"roundrect"` | 図形（四角・円・角丸の四角）。色や角の丸み（`border-radius`）などは `style` に書く |
| `<div data-el data-shape="triangle">` / `"star"` / `"callout"` | 図形（三角形・星・吹き出し）。形は `style` の `clip-path: polygon(…)` で切り抜く。`clip-path` は中の文字も切るので、挿入した図形は `display:grid` と `grid-template-columns` で文字を図形の内側の列に置いている（吹き出しは尻尾の高さの分を `padding-bottom` で空ける） |
| `<svg data-el data-shape="arrow" viewBox="..." preserveAspectRatio="none">` / `data-shape="line"` | 矢印・直線などの SVG 図形。`vector-effect="non-scaling-stroke"` を付けると伸ばしても線の太さが変わらない |
| `<table data-el data-table style="...">`<br>`<tbody><tr style="height: 50%"><th>…</th></tr><tr style="height: 50%"><td>…</td></tr></tbody></table>` | 表。`section` の直下に置き、位置と大きさは他の要素と同じく `style` に書く。中身はふつうの HTML の表で、セルの余白・区切り線・見出しの色などは `table` と各セルの `style` に書く（テーマ CSS には足さない）。挿入した表は1行目が `th` の見出しで、各行の `height` に表の高さの等分（%）を書く |
| `<img data-el src="images/<ハッシュ>.png">` | 画像。deck.html の隣の `images/` フォルダに普通の画像ファイルとして置き、相対パスで参照する（下記「画像」） |
| `<aside data-notes>…</aside>` | 発表者ノート（section の中に1つ、プレーンテキスト）。スライドには描画されない。複数あれば改行でつないで読み、保存すると1つにまとまる |

### 画像（images/）

- 画像は `images/` フォルダの直下に置き、名前は**中身の SHA-256（16進64文字）+ 拡張子**（`png` `jpg` `jpeg` `gif` `webp` `svg` `avif`）。
  名前が中身から決まるので、同じ名前のファイルは書き直さない。使わなくなった画像も消さない。
- アプリが管理するのは「`section` 直下の `img` 要素の `src` が `images/<英数字・_・->.<拡張子>` のもの」だけ。
  要素の中身の HTML に書いた `<img>`、テーマ CSS の `url()`、`../` や入れ子のフォルダを含むパス、外部の URL は対象外で、書いたまま残す
  （表示はブラウザ任せ。images/ の画像のように Blob URL に差し替えないので、多くの場合は表示されない）。
- 古い形式の埋め込み（`src="data:image/png;base64,..."`）も今までどおり読め、保存しても埋め込みのまま（images/ に移さない）。
- Chrome・Edge で開いたファイルが images/ の画像を使っていると、ツールバーに鍵の付いたフォルダのアイコン（フォルダへのアクセスを許可）が出る。
  押してファイルのあるフォルダを選ぶと、images/ の画像を読んで表示する（ほかのフォルダを選ぶと断る）。
  保存するとき、新しい画像は images/ に書く（フォルダの許可がまだなら、そのときフォルダを選ぶ）。
  フォルダに書けないとき（フォルダの選択をキャンセルした・別のフォルダを選んだ・デスクトップ直下などブラウザが選ばせないフォルダ）は、
  画像を data URI で deck.html に埋め込んで保存し、そのことを知らせる。埋め込んで保存したファイルは古い形式と同じ扱いになる（次に開いて保存しても埋め込みのまま）。
- フォルダを読み書きできないブラウザ（ダウンロードで保存する）では、画像を data URI で埋め込んだ1ファイルとして保存する。
- 読み込めていない画像（中身の無い images/ の画像）は `images/…` の参照のまま保存するので、開いたファイルと別のフォルダへ保存する
  （保存先を選んで、許可済みのフォルダの直下以外に置く・ダウンロードで保存する）ときは、保存する前に続けるかを聞く。
  保存先を選ぶのは、名前を付けて保存と、まだ開いていない（保存先の決まっていない）ファイルの上書き保存（Ctrl+S）。
  聞かないのは、Chrome・Edge で開いたファイルへの上書き保存と、保存先に許可済みのフォルダの直下を選んだとき。
  フォルダを許可していなければピッカーの前に聞くので、やめても何も作られない。許可済みなら選んだ後に聞くため、やめると選んだファイルが空で残る（ブラウザがピッカーの時点で作るため）。
- images/ から読む画像は 1つ 50MB まで。空・画像でない・大きすぎるファイルは読まない（理由はコンソールに出る）。

`data-shape` と `data-table` は種類の印で、アプリはこれを読んで見た目を変えない（見た目は `style` と中身が決める）。

位置は `left/top/width/height` を px で書く。それ以外のスタイルは自由。
`section` の直下の要素は、`data-el` が付いていなくても自由配置の要素として扱う（AI が付け忘れても壊れないように）。

## 構成

```
src/
  app/            ← TEA の中核（React に依存しない、テストあり）
    model.ts        Model（アプリの状態）
    msg.ts          Msg（起こりうる出来事）
    update.ts       update(model, msg) → model、元に戻す／やり直し
    store.ts        Model を保持して dispatch を受ける（Zustand）
  model/          ← ファイル形式と Deck の操作（React に依存しない、テストあり）
    types.ts        データ構造
    parse.ts        HTML → Deck
    serialize.ts    Deck → HTML（保存用）
    render.ts       Slide → 表示用 HTML（位置を解決して絶対配置にする）
    commands.ts     編集操作（古い Deck → 新しい Deck）
    geometry.ts     リサイズなどの位置計算
    images.ts       images/ の画像パスの判定・使っている画像の一覧
  plugin-api/     ← プラグインに公開する API（下記「プラグイン」）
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
  io/             ← ファイルの読み書き（Elm でいう Cmd）
    fileAccess.ts        ファイルの読み書きの形（FileAccess。開く・images/ を読む・保存・書き出し）
    file.ts              platform が選んだ FileAccess の関数を同じ名前で出すだけ
    file.browser.ts      ブラウザ版の FileAccess。File System Access API（無ければ input / ダウンロード）。images/ の読み書きも
    images.ts            画像のハッシュ・表示用の Blob URL・埋め込み用の data URI
    commands.ts          開く・保存の手順（終わったら Msg を送る）
    plugins.ts           外部プラグインの読み込み（ファイル・URL から import()）
  platform/       ← ブラウザ版とデスクトップ版（Tauri）で違うところだけ（起動時に1回選ぶ）
    index.ts             isTauri() で browser / desktop のどちらかを選んで platform として渡す
    types.ts             Platform の形（files・ask・tell・タイトル・閉じる前の確認）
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
examples/         ← 外部プラグインの例（sticky-note: 付箋）
src-tauri/        ← デスクトップ版（Tauri v2）の Rust 側と設定
  tauri.conf.json      ウィンドウ・ビルドの設定（dev は http://localhost:5173、build は dist/）
  capabilities/        Web 側から呼べる Tauri の機能（権限）。使うものだけを足す
  src/                 起動するだけの Rust（ロジックは書かない）
```

データの流れ（Elm の TEA と同じ）: 操作 → **Msg** → **update** → **Model** → 画面

## 操作

Ctrl のショートカットは、Mac では ⌘ でも同じに動く（ツールチップの表記は Ctrl のまま）。

| 操作 | 動作 |
|---|---|
| クリック / ドラッグ | 要素の選択 / 移動。スライドの外や何も無いところをクリックすると選択を外す |
| ハンドル（選択枠の四隅と各辺） | リサイズ。角のハンドルでは、画像は縦横比を保ち、ほかの要素は保たない。Shift を押している間は逆になる |
| ダブルクリック / Enter | テキスト編集（画像と SVG の図形は対象外）。Esc か外側のクリックで確定 |
| Delete / Backspace | 選んでいる要素の削除 |
| Esc | 要素の選択を外す |
| 矢印キー | 要素を選んでいるとき: 1px 移動（Shift で 10px）。選んでいないとき: ↑ / ↓ で前 / 次のスライド（← / → は何もしない） |
| PageUp / PageDown | 前 / 次のスライド（要素を選んでいないとき） |
| Ctrl+Z / Ctrl+Y（Ctrl+Shift+Z） | 元に戻す / やり直し。テキスト編集中・ノート欄・入力欄では、ブラウザの元に戻す / やり直しが働く |
| Ctrl+O / Ctrl+S / Ctrl+Shift+S | 開く / 上書き保存 / 名前を付けて保存（Chrome・Edge は開いたファイルに直接上書き。まだ開いていなければ保存先を選ぶ。他のブラウザはダウンロード）。この3つはテキスト編集中・ノート欄の入力中も効く |
| Ctrl+M | 新しいスライドを表示中のスライドの後ろに足す（表示中と同じレイアウト。表示中が1番目のレイアウト（ふつうは表紙）なら2番目のレイアウト） |
| Ctrl+D（要素を選んでいないとき） | スライドの複製 |
| サムネイルのクリック / ドラッグ | スライドの切り替え / 並べ替え |
| ツールバー | 開く・上書き保存・名前を付けて保存、元に戻す・やり直し、レイアウトを選んでスライド追加（＋）、スライドの複製・削除、図形・画像・表の挿入、配置、書式、検索と置換。ボタンはアイコンで、説明はマウスを乗せると出る。ウィンドウの幅が足りないと折り返す |
| 図形の挿入 | テキストボックス・四角・円・矢印のボタンはいつも出ている。図形のアイコン（ほかの図形を開く）を押すと、角丸の四角・三角形・星・吹き出し・直線のボタンが隣に出る（もう一度押すと閉じる）。押した図形を表示中のスライドの中央に置き、選ぶ。文字を入れられる塗りの図形（四角・円・角丸の四角・三角形・星・吹き出し）は、入れた文字が既定で読める大きさ（四角・円・角丸の四角・吹き出しは 40px、三角形・星は 32px）・白になるよう `style` に書いてある。四角・円・角丸の四角の文字は上下左右の中央に並ぶ。三角形・星・吹き出しに入れた文字は、図形の内側の真ん中の列に中央揃えで並ぶ（上下は、星は中央、吹き出しは尻尾を除いた部分の中央、三角形は底辺の近く）。直線は矢印と同じ SVG の図形で、文字は入れられない |
| 表のアイコン | 8 行 × 8 列のます目が開く。マウスを乗せた（フォーカスした）ます目までの大きさ（「3 行 × 4 列」など）が出て、押すとその大きさの表を表示中のスライドの中央に置き、選ぶ。1行目は見出しの行。セルは幅 200px・高さ 80px で、スライドに収まらなければ縮める。ます目の外を押すか Esc で閉じる（この Esc では要素の選択は外れない）。文字はダブルクリック / Enter で表ごとテキスト編集に入って打つ |
| 配置のアイコン | 選んでいる要素をスライドの左・左右中央・右・上・上下中央・下にそろえるボタンと、重なり順を変える最前面へ・前面へ・背面へ・最背面へのボタンが隣に出る（もう一度押すと閉じる）。そろえるときは描画後に測った大きさを使い、すでにそろっていれば何もしない。プレースホルダーは動かした軸の位置だけを上書きする。重なり順は、ファイルの中の要素の並び（後ろほど手前に描かれる）を入れ替える。前面へ・背面へは1つずつ動かす。すでに一番手前なら最前面へ・前面へを、一番奥なら背面へ・最背面へを押せない。要素の `style` に `z-index` が書かれているファイルでは、並びを入れ替えても見た目の重なりは変わらない（`z-index` のほうが勝つ）。要素を選んでいないとき・ドラッグ中・テキスト編集中は押せない |
| 虫めがねのアイコン | 検索と置換のパネルが、ツールバーの右端の下に開く（もう一度押すと閉じる。パネルの外をクリックしても閉じない）。開くと検索する文字の欄に入る。探す対象は、すべてのスライドの要素の文字と発表者ノート（スライドの順に、スライドの中は要素の並び順、ノートはその後）。大文字と小文字を区別する。タグ名・属性・`style` には当たらず、タグをまたぐ文字（`<b>ab</b>c` の `abc` など）にも当たらない。画面に見えない要素（`style`・`script`・`iframe`・`noscript` など）の中の文字も対象外。↓のアイコンか、検索する文字の欄で Enter を押すと次の一致へ移る（その一致のあるスライドに移って要素を選ぶ。ノートの一致なら要素の選択を外す）。はじめは表示中のスライドの先頭から探し、最後の次は最初に戻る。欄の隣に件数（「3 件」）・何件目か（「2 / 3」）・「見つかりません」が出る。置換のアイコンか、置き換える文字の欄で Enter を押すと、いま選んでいる一致だけを置き換えて次の一致へ移る（まだ一致を選んでいなければ、置き換えずに最初の一致を探す）。すべて置換のアイコンは、すべての一致を置き換えて「N 件を置き換えました」と出す（選択と表示中のスライドはそのまま）。置換もすべて置換も、1回の元に戻すで戻る。ノートを置き換えると、前後の空白を除いたノートになる。検索する文字が空のうちはボタンを押せず、ドラッグ中・テキスト編集中は何もしない。Esc でパネルを閉じ、虫めがねのボタンに戻る（この Esc では要素の選択は外れない）。閉じて開き直しても、入れた文字は残る |
| 書式（文字の大きさ・太字・斜体・揃え・文字の色・塗り） | 選んでいる要素1つの `style` に書く。文字の大きさは px の一覧から選ぶ（「指定しない」で消す）。太字・斜体は押すたびに切り替え、揃えは左 / 中央 / 右。文字の色と塗りは 8 色のパレットか「指定しない」から選ぶ（塗りは `background` に書く）。ボタンは今の書式を表す（押された状態、色のアイコンの下の帯）。要素を選んでいないとき・画像や SVG の図形など（ファイルに書いた video・audio・iframe・canvas・object・embed も）を選んでいるとき・ドラッグ中・テキスト編集中は押せない。パレットはその外を押すか Esc で閉じる（この Esc では要素の選択は外れない） |
| 画像の挿入（ボタン・貼り付け・ドラッグ&ドロップ） | ボタンでファイルを選ぶ（複数可）か、画像を貼り付ける（Ctrl+V など）か、画像のファイルを中央の作業領域（スライドの周りの余白を含む）にドロップすると、表示中のスライドに置く。スライドの 8 割に収まるよう縮め（小さい画像は拡大しない）、中央に置く。複数なら 40px ずつずらして重ね、最後の1枚を選ぶ。入れられないファイル（画像でない・空・50MB 超・対応しない形式）は理由を出して知らせる。テキスト編集中・ノート欄・文字の入力欄での貼り付けと、画像を含まない貼り付けは、ふつうの貼り付けのまま（チェックボックスやボタンなど、文字を打てない部品にフォーカスがあるときは画像が入る）。作業領域の外にドロップしても何も起きない |
| 鍵の付いたフォルダのアイコン | images/ の画像を表示するため、ファイルのあるフォルダへのアクセスを許可する（Chrome・Edge で、読み込めていない images/ の画像があるときだけ出る）。読めなかった画像があれば件数を知らせる |
| 読み込めていない画像があるまま別の場所に保存 | 保存する前に、続けるかを聞く（Chrome・Edge で開いたファイルへの上書きと、名前を付けて保存で許可済みのフォルダの直下を選んだときは聞かない。詳しくは「画像（images/）」） |
| ノート欄（キャンバスの下） | 発表者ノート。フォーカスを外すと確定し、元に戻せる |
| パズルのアイコン | プラグインの一覧。有効／無効の切り替え、外部プラグインの読み込み（ファイル・URL）と取り外し |
| 保存していない変更があるとき | ファイル名とタブの題名に ● が付く。別のファイルを開く・ページを閉じるときに確認する |
| スクリーンのアイコン | 発表用 HTML を書き出す（下記「発表用 HTML」）。保存先を選ぶ（Chrome・Edge 以外はダウンロード）。プラグインが足した書き出しの形式も、同じ並びにアイコンで出る |

空のプレースホルダーには、編集画面だけ「ダブルクリックしてタイトルを入力」などの案内が出る（保存・書き出しには含まれない）。

### 発表用 HTML

書き出した HTML は1ファイルで、画像も中に入っている（同じ画像を複数のスライドで使っても、入るのは1回だけ）。他の PC でダブルクリックして開けば、ネットワークなしで発表できる（編集はできない。編集の正本は deck.html）。
スライドは編集画面と同じ描画で、ウィンドウの大きさに合わせて縦横比を保って拡大縮小する。

| 操作 | 動作 |
|---|---|
| → / ↓ / Space / PageDown / クリック | 次のスライド |
| ← / ↑ / PageUp | 前のスライド |
| Home / End | 最初 / 最後のスライド |
| F | 全画面の切り替え（Esc でも戻る）。元の画面で押す（発表者の画面で押しても何も起きない） |
| P | 発表者の画面を別ウィンドウで開く（今と次のスライド・ノート・位置・経過時間）。どちらの画面で送っても両方が変わる。ポップアップを止められたときは、ノートを重ねて出す |
| N | ノートをスライドの下に重ねて出す / 消す |
| R | 発表者の画面の経過時間を 0 に戻す（どちらの画面で押してもよい。発表者の画面の経過時間の隣のボタンでも） |

読み込めていない画像（images/ のフォルダを許可していないなど）は表示されないので、書き出す前に続けるかを聞く。
images/ の外を指す画像やテーマ CSS の `url()` など、アプリが管理していない参照は書いたまま残る。

## プラグイン

すべての機能（図形の挿入など）はプラグインとして作られていて、後から外部のプラグインを読み込める。
同梱のプラグインも外部のプラグインも、起動時・読み込み時に同じ仕組み（`registerPlugin`）で登録される。

**注意: 外部のプラグインはアプリと同じ権限で動く。信頼できるものだけを読み込むこと。**
読み込んだ外部プラグインは、ページを開き直すと外れる（いまは覚えておかない）。

### 外部プラグインの書き方

1ファイルの ES モジュール（素の JavaScript、ビルド不要）。ほかのファイルは import しない。
アプリの API は引数で受け取る。手本は [examples/sticky-note/plugin.js](examples/sticky-note/plugin.js)。

```js
export default function myPlugin(api) {   // api: アプリの API（plugin-api の `api`）
  return {
    name: 'my-plugin',                     // 英小文字・数字・ハイフン。Msg の接頭辞になる
    apiVersion: '1.0',                     // 作ったときの API の版
    title: '表示名',
    update(model, msg) {                   // (Model, Msg) → Model の純粋関数。msg.type は 'my-plugin/…'
      return model;
    },
    onKey(model, key) { return null; },    // 任意。土台が扱わなかったキーを自分の Msg に変える
    toolbar: {                             // 任意。ツールバーの部品
      mount(container, ctx) {              // container に DOM を作る。ctx: getModel / dispatch / subscribe / slideArea
        return () => {};                   // 片付ける関数を返す
      },
    },
    exporters: [{                          // 任意。書き出しの形式（1.5 から。下の「書き出しの形式」）
      id: 'notes', title: 'ノート', extension: 'txt', mimeType: 'text/plain',
      export: ({ deck }) => new Blob([deck.slides.map((s) => s.notes).join('\n')], { type: 'text/plain' }),
    }],
  };
}
```

| api の中身 | 用途 |
|---|---|
| `edit(model, deck)` | Deck を変える（元に戻すの履歴に1件積む） |
| `withNewIds(model, fn)` | 新しい要素の id を作る（返り値の `nextId` を Model に入れる） |
| `currentSlide` / `findElement` / `isBusy` | 表示中のスライド、表示中のスライドの要素、ドラッグ・編集中か |
| `insertElement` / `updateElement` / `deleteElement` / `setNotes` | Deck の編集（新しい Deck を返す）。何も変わらなければ元の Deck をそのまま返す |
| `updateElement(deck, slideId, elementId, { rect?, html?, style? })` | 要素の位置と大きさ（`rect`。整数の px に丸める）・中身の HTML・位置以外のインラインスタイル（`style`。1.6 から）を変える。`style` は渡した文字列で置き換え、文字列でなければ無視する。`left` `top` `width` `height` の宣言は捨てる（位置は `rect` が持つ。描画で `rect` より後ろに書かれて勝ってしまうため）。ほかの宣言や CSS として正しいかは確かめない |
| `moveElement(deck, slideId, elementId, toIndexAfterRemoval)` | 要素の重なり順を変える。`elements` の並びが重なり順で、後ろほど手前に描かれる。位置は要素を取り除いた後の並びで数える（最前面は `elements.length - 1`、最背面は `0`）。同じ位置・範囲外・整数でない位置・無い要素なら何もしない（端に丸めない）。1.6 から |
| `getPluginState` / `setPluginState` | プラグイン自身の状態（`model.plugins[名前]`。保存せず、元に戻すの対象外） |
| `imagePathOf(blob)` | 画像の Blob から置き場所のパス `images/<SHA-256>.<拡張子>` を作る（非同期。対応しない型なら `null`）。1.2 から |
| `sha256Hex(blob)` / `imagePath(hash, mimeType)` / `isImagePath(src)` | 上の部品: 中身のハッシュ（非同期）、ハッシュと型からパス、管理対象の画像パスか。1.2 から |
| `checkImageFile(file)` / `extensionOf(mimeType)` | 受け取った画像のファイルを確かめる: だめなら理由の文字列（File でない・空・画像でない・50MB 超）、images/ に置ける型なら拡張子（置けなければ `null`）。1.3 から |
| `renderSlideHtml(deck, slide, resolveSrc?)` / `baseCss(deck)` | 編集画面・サムネイルと同じスライドの描画（`<section>` の HTML）と、その下に敷く CSS（Shadow DOM の中で `deck.css` の前に置く）。`resolveSrc` は images/ の画像のパスを表示用の src に変える関数。1.5 から |
| `dataUriSrc(images)` | 画像（パス → Blob）を data URI にして、`resolveSrc` に渡せる関数を作る（非同期。中身の無いパスはそのまま）。1.5 から |
| `version` | アプリの API の版 |

**Plugin の欄**（`name` と `apiVersion` のほかは任意。キー操作だけ・部品だけのプラグインもありうる）

| 欄 | 約束 |
|---|---|
| `name` | 英小文字で始まる英小文字・数字・ハイフン。自分の Msg の type の `/` より前と一致させる（ずれると Msg が届かず、コンソールに警告が出る） |
| `apiVersion` | 作ったときの API の版（例: `'1.0'`）。下の「版の互換性」 |
| `title` / `description` | プラグインの一覧に出す名前と説明（文字列） |
| `update(model, msg)` | 自分の Msg を処理する純粋関数。Model を返す（`...model` を展開して作る。欄が欠けた Model、`images` の値が Blob でない Model、例外は断られ、Model はそのまま） |
| `onKey(model, key)` | 土台が扱わなかったキーを自分の Msg に変える。扱わないなら `null`。返してよいのは自分の Msg だけ（土台の Msg を返すと断られる）。`key.mod` は Ctrl または Mac の Cmd |
| `toolbar.mount(container, ctx)` | container の中に DOM を作り、片付ける関数を返す。UI フレームワークに依存しない形なので、React を使わなくても作れ、アプリと React の版が違っても壊れない |
| `exporters` | 書き出しの形式の配列（下の「書き出しの形式」）。土台がツールバーにボタンを出し、保存先を選ばせて書く。形が違えばプラグインごと登録しない。1.5 から |

| ctx の中身 | 用途 |
|---|---|
| `getModel()` | 今の Model を読む |
| `dispatch(msg)` | Msg を送る（状態を変える唯一の入口）。Msg の形（type が文字列のオブジェクト）でないものは捨てられる |
| `subscribe(fn)` | Model が変わるたびに `fn` を呼ぶ。戻り値を呼ぶと外れる。`fn` が例外を出しても、アプリと他の部品は止まらない |
| `slideArea()` | スライドを表示している作業領域の要素（ファイルのドロップ先などに使う）。無ければ `null`。土台の内部のクラス名（`.stage` など）は API ではないので、こちらを使う。1.4 から |

部品の ctx は 1.5 では変わらない（書き出しは部品からでなく、土台が出すボタンから始まる）。

**書き出しの形式**（`exporters` の各項目。1.5 から）: 土台が、有効なプラグインの形式ごとにツールバーへアイコンのボタンを出す。
押されると先に保存先を選ばせ（ファイルシステムアクセス API が無ければダウンロード）、そのあとで `export` を呼んで、返った Blob をそのファイルに書く。
候補のファイル名は「開いたファイルの名前（拡張子なし）-id.extension」。読み込めていない画像があれば、書き出す前に続けるかを聞く。

| 欄 | 約束 |
|---|---|
| `id` | プラグインの中で重ならない、英小文字で始まる英小文字・数字・ハイフン。ファイル名の候補にも使う |
| `title` | 形式の名前（空でない文字列）。ボタンのツールチップと、保存先のピッカーの種類の説明に出る |
| `extension` / `mimeType` | 拡張子（点を付けない英小文字・数字。例: `html`）と MIME 型（例: `text/html`） |
| `icon` | 任意。ボタンのアイコンの SVG の文字列（`<svg` で始まる。24×24 の viewBox で `stroke="currentColor"` にすると他のボタンとそろう）。無ければ既定のアイコン |
| `export({ deck, images, fileName })` | Blob か Promise<Blob> を返す。`images` は Deck が使っている、中身のある画像だけ（パス → Blob）。例外・Blob でない値は断られ、理由が画面に出る |

**Model の主な欄**（読むときの約束。書き換えは `edit` / `setPluginState` などを通す）

| 欄 | 意味 |
|---|---|
| `deck` / `savedDeck` | 今の Deck / 最後に保存した（開いた）時点の Deck。`deck !== savedDeck` なら未保存（参照で比べるので、元に戻すで保存時点まで戻れば未保存でなくなる） |
| `current` / `selectedId` / `editingId` | 表示中のスライド番号（0 始まり）/ 選択中の要素 / テキスト編集中の要素 |
| `boxes` | 表示中のスライドの各要素の、描画後に測った位置と大きさ（スライド px）。ファイルに幅・高さが無い要素もあるので、位置の起点にはこちらを使う。保存しない |
| `gesture` | ドラッグ（移動・リサイズ）の途中経過。`handle` が `null` なら移動。`before` は始める前の Deck で、終わったときに履歴へ1件だけ積む |
| `history` | `past` は古い順（最後が直前）、`future` は元に戻した分（先頭が直後） |
| `nextId` | 新しいスライド・要素の id の連番（`n1`, `n2`, …）。読み込んだファイルの id（`e1`, `s1`, …）とは重ならない。`withNewIds` が進める |
| `plugins` | 各プラグイン自身の状態（`getPluginState` / `setPluginState`）。保存せず、元に戻すの対象外。別のファイルを開いても残る |
| `images` | images/ の画像の中身（パス → Blob）。履歴にも未保存の判定にも入らず、増えるだけで消えない。別のファイルを開くと空になる |
| `canReadFolder` | 開いたファイルの隣の images/ を読みに行けるか（Chrome・Edge でファイルを開いたとき true） |

**Deck の型**: 位置と大きさ（`Rect` の `x` `y` `w` `h`）はスライド座標の px（1920×1080 が基準）。
`SlideElement` の `id` はアプリの中だけで使い、ファイルには保存しない。`ph` があればプレースホルダーで、`rect` はレイアウトの位置への上書き分だけ。
`style` は位置以外のインラインスタイル、`attrs` は `src` などその他の属性、`html` は中身の HTML。`Slide` の `notes` はプレーンテキスト。

**画像を置く**（1.2 から）: 画像の中身は Deck ではなく `model.images`（パス → Blob。保存のときに images/ に書かれる）に入る。
部品で Blob を受け取ったら `imagePathOf` でパスを作り、`ctx.dispatch({ type: 'ImagesAdded', images: { [パス]: blob } })` で中身を渡してから、
自分の Msg の update で `insertElement` を使い `{ tag: 'img', attrs: { src: パス }, … }` を置く。
`ImagesAdded` は、キーが画像のパスでない・値が Blob でない項目を捨て、すでにある画像は上書きしない。

### 部品の見た目（共通のクラスと色）

部品をアプリと同じ見た目にするには、アプリのスタイルにある次のクラスと CSS 変数を使う（API 1.1 から）。
アプリの UI の方針: 区切りは線でなく背景の色差と余白で表し、ボタンはアイコンにして説明はツールチップ（`title`）に書く。

| クラス | 用途 |
|---|---|
| `button.icon-button` | アイコンだけのボタン（32px 四方）。中に SVG（24×24 の viewBox、`stroke="currentColor"`）を入れると 18px で表示され、hover・無効の色に従う。`title` と `aria-label` に説明を書く |
| `button.button` | 文字のボタン（どうしても文字が要るとき） |

ツールバーの部品は、くぼんだ背景のまとまりの中に置かれる（中のボタンは背景が透明になる）。
アイコンはアプリと同じ [lucide](https://lucide.dev)（ISC ライセンス）の形を写すとそろう。手本は examples/sticky-note。

| CSS 変数 | 意味 |
|---|---|
| `--bg-surface` / `--bg-sunken` / `--bg-app` | 面 / 面の中のくぼみ / 一番下の地 |
| `--bg-hover` / `--bg-selected` | 乗ったとき / 選んでいるもの |
| `--fg` / `--fg-muted` / `--accent` | 文字 / 控えめな文字 / 強調 |

クラス名と変数は API の一部として扱う（消す・意味を変えるときは API のメジャーを上げる）。

**版の互換性**: API の版は「メジャー.マイナー」。プラグインの `apiVersion` のメジャーがアプリと同じで、マイナーがアプリ以下なら読み込める。
関数や欄を足しただけならマイナー、消した・意味を変えたならメジャーを上げる。

| 版 | 足したもの |
|---|---|
| 1.1 | 部品の見た目の約束（共通クラス `.button` / `.icon-button` と CSS 変数） |
| 1.2 | images/ の画像（`Model.images`、Msg の `ImagesAdded`、`imagePathOf` / `sha256Hex` / `imagePath` / `isImagePath`） |
| 1.3 | 受け取った画像のファイルを確かめる `checkImageFile` / `extensionOf`（画像の挿入のプラグインが、土台と同じ上限・同じ対応形式で断れるように） |
| 1.4 | 部品の ctx に `slideArea()`（スライドの表示領域の要素。プラグインが土台の内部のクラス名に頼らずにドロップ先を決められるように） |
| 1.5 | Plugin の `exporters`（書き出しの形式。土台がボタンを出して保存先を選ばせる）と、書き出しに使う `renderSlideHtml` / `baseCss` / `dataUriSrc` |
| 1.6 | `updateElement` の `style`（要素の見た目を変える）と、重なり順を変える `moveElement`（書式・整列のプラグインが土台を触らずに作れるように） |

型の一覧は [src/plugin-api/index.ts](src/plugin-api/index.ts)。

読み込み: ツールバーのパズルのアイコン（プラグイン）→ ファイルのアイコン（ファイルから読み込む）か、URL を入れて → のアイコン
（URL の場合は、そのサーバーが CORS を許可している必要がある）。
