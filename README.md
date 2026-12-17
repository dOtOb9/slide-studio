<div align="center">

<img src="docs/images/hero.png" alt="左に deck.html のコード、右に同じ資料を開いた Slide Studio の画面" width="100%">

<br><br>

**AI が書いた HTML を、PowerPoint のようにつかんで直せるスライドエディタ。**

[![Windows 版をダウンロード](https://img.shields.io/github/v/release/dOtOb9/slide-studio?label=Windows%20%E7%89%88%E3%82%92%E3%83%80%E3%82%A6%E3%83%B3%E3%83%AD%E3%83%BC%E3%83%89&style=for-the-badge&color=2a9d8f&labelColor=1e3a5f)](https://github.com/dOtOb9/slide-studio/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/dOtOb9/slide-studio/ci.yml?branch=main&label=CI&style=for-the-badge&labelColor=1e3a5f)](https://github.com/dOtOb9/slide-studio/actions/workflows/ci.yml)

[使い方](docs/usage.md) ・ [ファイル形式](docs/file-format.md) ・ [プラグイン](docs/plugins.md) ・ [開発](docs/development.md)

</div>

## 動かすと、HTML が変わる

<img src="docs/images/demo.gif" alt="図形を動かし、伸ばし、色と文字を変えると、下に出した HTML の値が同時に変わる様子" width="100%">

<sub>下の黒い帯は、変わっていく HTML を見せるために重ねたものです。アプリの画面には出ません。</sub>

<br>

資料の正体は、1 つの `deck.html` です。専用の形式に閉じ込めないので、AI にもエディタにも Git にも、そのまま渡せます。

```html
<section data-layout="title-body">
  <div data-ph="title">AI が書いて、人が仕上げる</div>
  <div data-el style="left:730px; top:400px; width:460px; height:400px; background:#2a9d8f">
    画面で動かして直す
  </div>
</section>
```

## できること

<table>
<tr>
<td width="50%" valign="top">

### 🖱️ つかんで直す

図形・文字・画像・表を置いて、ドラッグで動かす。配置、重なり順、書式、コピー、元に戻すもそろっています。

</td>
<td width="50%" valign="top">

### 🤖 AI に任せる

ただの HTML なので、保存してから AI に「3 枚目を直して」と頼めます。直ったらファイルを開き直して、画面で続きから。

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🎤 そのまま発表

1 ファイルの発表用 HTML を書き出し。ネットなしでブラウザだけで開け、ノートと経過時間が見える発表者の画面も付きます。

</td>
<td width="50%" valign="top">

### 🧩 機能を足す

図形も表も検索も、すべてプラグイン。JavaScript 1 ファイルで自分の機能を足せます。

</td>
</tr>
</table>

## 始める

### Windows で使う

1. [Releases](https://github.com/dOtOb9/slide-studio/releases/latest) から `slide-studio_<版>_x64-setup.exe` をダウンロードして開く（管理者権限は要りません）。
2. [examples/showcase/deck.html](examples/showcase/deck.html) を開き、右上のダウンロードのボタンで保存して、Slide Studio で開く。上の画像の資料が動かせます。

新しい版が出ると、アプリの中から更新できます。コード署名をしていないため、Windows が発行元の警告を出すことがあります。

### ブラウザで動かす

[Node.js](https://nodejs.org/) 22 以上を入れてから、次を実行します。

```
git clone https://github.com/dOtOb9/slide-studio.git
cd slide-studio
npm install
npm run dev
```

`http://localhost:5173` を開きます。Chrome か Edge なら、開いたファイルにそのまま上書き保存できます。

## AI に頼むときは

[ファイル形式の説明](docs/file-format.md)を一緒に渡すと、Slide Studio で直しやすい資料になります。

> docs/file-format.md の書き方で、新入社員向けの「パスワードの守り方」を 5 枚の deck.html にして。図形と文字は別々の要素にして、あとから動かせるように。

## まだできないこと

作っている途中のアプリです。複数の要素をまとめて選ぶ、回転、ほかの要素に合わせるガイド、PDF と PowerPoint への書き出しは、まだありません。
