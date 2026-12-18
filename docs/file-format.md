[← README](../README.md)

# ファイル形式（deck.html）

| 書き方 | 意味 |
|---|---|
| `<meta name="slide-size" content="1920x1080">` | スライドの大きさ |
| `<style>` | テーマ CSS |
| `<template data-layout="名前">` | レイアウト（マスター）。中の `data-ph` がプレースホルダー |
| `<section data-layout="名前">` | スライド1枚 |
| `<div data-ph="title">` | プレースホルダー。位置はレイアウトから継承し、`style` に書いた分だけ上書き |
| `<div data-el style="left:..px; top:..px; width:..px; height:..px">` | 自由配置の要素 |
| `<div data-el data-shape="rect">` / `"ellipse"` / `"roundrect"` | 図形（四角・円・角丸の四角）。色や角の丸み（`border-radius`）などは `style` に書く |
| `<div data-el data-shape="triangle">` / `"star"` / `"callout"` | 図形（三角形・星・吹き出し）。形は `style` の `clip-path: polygon(…)` で切り抜く。`clip-path` は中の文字も切るので、挿入した三角形・星は `display:grid` と `grid-template-columns` で、吹き出しは尻尾の高さの分の `padding-bottom` で、文字を図形の内側に置いている |
| `<svg data-el data-shape="arrow" viewBox="..." preserveAspectRatio="none">` / `data-shape="line"` | 矢印・直線などの SVG 図形。`vector-effect="non-scaling-stroke"` を付けると伸ばしても線の太さが変わらない |
| `<table data-el data-table style="...">`<br>`<tbody><tr style="height: 50%"><th>…</th></tr><tr style="height: 50%"><td>…</td></tr></tbody></table>` | 表。`section` の直下に置き、位置と大きさは他の要素と同じく `style` に書く。中身はふつうの HTML の表で、セルの余白・区切り線・見出しの色などは `table` と各セルの `style` に書く（テーマ CSS には足さない）。挿入した表は1行目が `th` の見出しで、各行の `height` に表の高さの等分（%）を書く |
| `<img data-el src="images/<ハッシュ>.png">` | 画像。deck.html の隣の `images/` フォルダに普通の画像ファイルとして置き、相対パスで参照する（下の「画像（images/）」） |
| `<aside data-notes>…</aside>` | 発表者ノート（section の中に1つ、プレーンテキスト）。スライドには描画されない。複数あれば改行でつないで読み、保存すると1つにまとまる |

## 画像（images/）

- 画像は `images/` フォルダの直下に置き、名前は**中身の SHA-256（16進64文字）+ 拡張子**（`png` `jpg` `jpeg` `gif` `webp` `svg` `avif`）。
  名前が中身から決まるので、同じ名前のファイルは書き直さない。使わなくなった画像も消さない。
- アプリが管理するのは「`section` 直下の `img` 要素の `src` が `images/<英数字・_・->.<拡張子>` のもの」だけ。
  要素の中身の HTML に書いた `<img>`、テーマ CSS の `url()`、`../` や入れ子のフォルダを含むパス、外部の URL は対象外で、書いたまま残す
  （表示はブラウザ任せ。images/ の画像のように Blob URL に差し替えないので、多くの場合は表示されない）。
- 古い形式の埋め込み（`src="data:image/png;base64,..."`）も今までどおり読め、保存しても埋め込みのまま（images/ に移さない）。
- Chrome・Edge で開いたファイルが images/ の画像を使っていると、ツールバーに「画像を表示」のボタン（鍵の付いたフォルダ。フォルダへのアクセスを許可する）が出る。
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

要素の大きさの CSS の変数 `--el-w` / `--el-h` はファイルに書かない（保存しても入らない）。アプリが描くとき（編集画面・サムネイル・発表用 HTML）に、
各要素の `style` の最後に幅と高さ（px）を `!important` 付きで足す（[プラグイン](plugins.md)の「要素の大きさの変数」）。
ファイルの `style` に同じ名前の変数を書いても、描くときは捨てる（ファイルには書いたまま残る）。大きさのある要素では、どう書いてもアプリの値が勝つ。

見本は [examples/showcase/deck.html](../examples/showcase/deck.html)。
