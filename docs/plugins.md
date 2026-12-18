[← README](../README.md)

# プラグイン

すべての機能（図形の挿入など）はプラグインとして作られていて、後から外部のプラグインを読み込める。
同梱のプラグインも外部のプラグインも、起動時・読み込み時に同じ仕組み（`registerPlugin`）で登録される。

**注意: 外部のプラグインはアプリと同じ権限で動く。信頼できるものだけを読み込むこと。**
読み込んだ外部プラグインは、ページを開き直すと外れる（いまは覚えておかない）。

## 外部プラグインの書き方

1ファイルの ES モジュール（素の JavaScript、ビルド不要）。ほかのファイルは import しない。
アプリの API は引数で受け取る。手本は [examples/sticky-note/plugin.js](../examples/sticky-note/plugin.js)。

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

**書き出しの形式**（`exporters` の各項目。1.5 から）: 土台が、有効なプラグインの形式ごとにツールバーへボタン（アイコンと、`title` のラベル）を出す。
押されると先に保存先を選ばせ（ファイルシステムアクセス API が無ければダウンロード）、そのあとで `export` を呼んで、返った Blob をそのファイルに書く。
候補のファイル名は「開いたファイルの名前（拡張子なし）-id.extension」。読み込めていない画像があれば、書き出す前に続けるかを聞く。

| 欄 | 約束 |
|---|---|
| `id` | プラグインの中で重ならない、英小文字で始まる英小文字・数字・ハイフン。ファイル名の候補にも使う |
| `title` | 形式の名前（空でない文字列）。ボタンのラベル・ツールチップと、保存先のピッカーの種類の説明に出る（ラベルになるので短くする） |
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

**要素の大きさの変数**（1.7 から）: 土台がスライドを描くとき（`renderSlideHtml`。編集画面・サムネイル・発表用 HTML で同じ）、各要素の `style` の最後に
`--el-w`（幅）と `--el-h`（高さ）を px で、`!important` 付きで足す。要素の `style` に `calc(var(--el-w, 360px) * 0.25)` のように書くと、
その要素自身の大きさに比べた値にできる（`%` の余白はスライドの幅に、container query の単位は先祖の入れ物に対する値なので、要素自身の大きさには使えない）。

```js
api.updateElement(deck, slideId, id, { style: 'padding:0 calc(var(--el-w, 360px) * 0.25) 24px' })
```

- 値は描いたときの大きさ（`rect`。プレースホルダーはレイアウトから受け継いだ大きさとスライドでの上書きを合わせたもの）。リサイズのドラッグ中も、描き直すたびに新しい大きさになる。
- 大きさがファイルに無い要素（幅や高さを書いていない・px でない）には、その変数を書かない（描くときに測らない）。幅か高さの片方だけがあれば、ある方だけを書く。
  プレースホルダーは、スライドの `style` に px でない幅や高さ（`width:auto` など）を書いても、変数はレイアウトから受け継いだ大きさになる（実際の大きさとずれる）。
- 変数は保存しないので、deck.html をアプリの外で開いたときや、AI が書いたファイルにも入っていない。**`var()` には必ず既定値（挿入するときの大きさなど）を書く**（既定値が無いと、変数が無いときにその宣言が無効になる）。
- 名前は土台のもの。`style` に同じ名前の変数を書いても、描くときに捨てられ、大きさのある要素では `!important` を付けても土台の値が勝つ（自分の変数が要るなら別の名前にする）。中の要素にも受け継がれる（CSS の変数の決まり）。

## 部品の見た目（共通のクラスと色）

部品をアプリと同じ見た目にするには、アプリのスタイルにある次のクラスと CSS 変数を使う（API 1.1 から）。
アプリの UI の方針: 区切りは線でなく背景の色差と余白で表す。ボタンはアイコンだけにせず、アイコンの下に短い文字のラベルを付け、長い説明とショートカットはツールチップ（`title`）に書く。

| クラス | 用途 |
|---|---|
| `button.icon-button` | アイコンのボタン。中に SVG（24×24 の viewBox、`stroke="currentColor"`）を入れると 18px で表示され、hover・無効・押された状態（`aria-pressed` / `aria-expanded`）の色に従う。`title` に説明を書く |
| `span.icon-button-label` | `.icon-button` の中の SVG の後ろに置くと、アイコンの下に小さな文字のラベルが出る（ボタンは高さ 42px になる。1.8 から）。何をするかが分かる 2〜5 文字ほどの言葉にする。読み上げの名前はこのラベルになるので、`aria-label` は付けない |
| `button.button` | 文字のボタン（どうしても文字が要るとき） |

ツールバーの部品は、くぼんだ背景のまとまりの中に置かれる（中のボタンは背景が透明になる。窓の幅が足りないと、まとまりの中でも折り返す）。
ラベルの付け方（手本は examples/sticky-note）:

```js
const button = document.createElement('button');
button.className = 'icon-button';
button.innerHTML = ICON_SVG;
const label = document.createElement('span');
label.className = 'icon-button-label';
label.textContent = '付箋';
button.append(label);
button.title = '付箋を貼る';
```

ラベルの無い `.icon-button`（1.7 までの書き方）も、今までどおり 32px 四方のアイコンだけのボタンとして出る。
同梱のプラグイン（React）は `src/plugin-api/IconButton.tsx` の `IconButton`（`label` が必須、`title` は任意）を使う。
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
| 1.7 | 描いた各要素の `style` に、要素の大きさの CSS の変数 `--el-w` / `--el-h`（上の「要素の大きさの変数」。三角形・星の文字を、grid を使わずに図形の幅に比べた余白で内側に置けるように） |
| 1.8 | ボタンの目に見えるラベルのクラス `.icon-button-label`（上の「部品の見た目」。アイコンだけのボタンでは何のボタンか分からなかったため） |

型の一覧は [src/plugin-api/index.ts](../src/plugin-api/index.ts)。

読み込み: ツールバーの「プラグイン」→「ファイルから」（ファイルから読み込む）か、URL を入れて「読み込む」
（URL の場合は、そのサーバーが CORS を許可している必要がある）。
