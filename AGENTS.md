# AGENTS.md

AI エージェント（Claude Code ほか）がこのリポジトリで作業するときの指示書。

## プロジェクト

HTML を正本にした、PowerPoint のように GUI で編集できるスライドエディタ。
- 他の人に配布する前提。共同編集は対象外。AI 連携は「外部の AI が deck.html を直接編集できる」まで。
- **オーナーは React の基礎を学びながら進めている。** コードは AI が書き、オーナーが読んで理解する。
  → 賢い抽象化より、読んで追える素直なコードを優先する。**コードにコメントは書かない**（下記「コメントを書かない」）。
    設計意図は、名前・型・名前付きの関数や定数への切り出し・テスト名で表し、コードから類推できるようにする。

## コマンド

```
npm run dev          # 開発サーバー
npm test             # 単体テスト（vitest run）
npm run typecheck    # 型チェック（tsc -b）
npm run lint         # lint（eslint .。src に加えて examples/ と設定ファイルも見る）
npm run check        # 上の3つを順に
npm run tauri dev    # デスクトップ版（Tauri）を開発用のウィンドウで開く（Windows。前提は docs/development.md「起動」）
npm run tauri build  # デスクトップ版のリリース版とインストーラー（src-tauri/target/。git に入れない）
```

作業の区切りでは、上の3つがすべて通っていること（Tauri の2つは CI で走らせない。デスクトップ版の振る舞いは `src/platform/` のテストで固め、画面は手元の `npm run tauri dev` で確かめる）。GitHub Actions の CI（`.github/workflows/ci.yml`）も同じ3つを走らせる
（すべてのブランチへの push で走り、同じリポジトリからの PR には push の結果が付く）。
PR ではもう1つ、`.github/workflows/pr-review-record.yml` が PR の本文に「監査役のレビュー」の記録があるかを確かめる（Draft は対象外。下記「PR の本文」。検査は `scripts/check-pr-body.mjs`）。

`v*` のタグの push では `.github/workflows/release.yml` がインストーラーを作り、Release の下書きに付ける（手順は docs/development.md「リリースの手順」。検査と latest.json は `scripts/release.mjs`）。
タグを付ける・下書きを公開するのはオーナーだけ。版は `package.json` だけに書く。署名の秘密を使う `release.yml` では、外部の action を完全なコミット SHA で固定し、版は `name:` に書く。

**main のブランチ保護**（オーナーの決定 2026-11-17）: 必須のステータスは `check-body`（pr-review-record のジョブ）と `pr-ci-audit` の2つで、管理者にも適用する。
- `pr-ci-audit` は GitHub Actions ではなく、**制御役が付ける印**（commit status）。PR・CI の監査役が「マージしてよい」と判定し、報告に書いた完全な SHA が
  PR の先頭と同じで、**PR のベースが main のときだけ**付ける（「作業ループ」7）。新しく push すると先頭が変わって印が外れるので、監査をやり直すまでマージできない。
  ベースが main でない PR（スタックの上の層）には印を付けない。印は SHA に付くので、ベースを付け替えても先頭が同じなら残ってしまい、確かめ直しの前にマージできるため。
- 入れた理由: PR #5 と #6 が、PR・CI の監査役の監査が終わる前にマージされた。監査の完了が文書の約束だけで、マージを止めるものが無かったため。
- 例外は作らない。制御役がマージしてよい PR（依存の更新・文書だけ）も、この仕組みを入れた PR 自体も、`pr-ci-audit` が緑になるまでマージできない。

**Windows の注意**: Git Bash で `cd /c/workspace/slide-studio` の形で移動して vitest を実行すると、
全テストが `Cannot read properties of undefined (reading 'config')` で失敗する（コードの問題ではない）。
PowerShell から実行するか、Git Bash なら `cd C:/workspace/slide-studio` の形で移動してから実行する。
GUI の挙動を変えたときは、実ブラウザでも確認する（後述）。

## アーキテクチャの約束

Elm の TEA（The Elm Architecture）に沿う。

```
            ┌──────── Msg ◀──── view（components/）・Sub（hooks/）
            ▼
update(model, msg) ─▶ Model ─▶ view が描画 ─▶ SlideView が renderSlideHtml で Shadow DOM に描く
  （app/update.ts）    （app/model.ts）

deck.html ─parse─▶ Deck（Model の一部）─serialize─▶ deck.html
```

| 層 | 置き場所 | 中身 |
|---|---|---|
| Model | `app/model.ts` | 保存するもの（Deck）、履歴、操作の状態（選択・ドラッグ・編集）、測った要素位置、images/ の画像の中身（`images`。履歴と未保存の判定の外） |
| Msg | `app/msg.ts` | 起こりうる出来事の一覧（判別可能な共用体） |
| update | `app/update.ts` | `(Model, Msg) → Model` の純粋関数。履歴の積み方もここ |
| ランタイム | `app/store.ts` | Model を持ち `dispatch(msg)` を受けるだけ。ロジックを書かない |
| view | `components/` | Model を読んで描画し、Msg を送るだけ |
| Sub | `hooks/` | DOM の出来事（キー、描画後の位置測定、テキスト確定）を Msg に変える |
| Cmd | `io/` | ファイルの読み書きなど外の世界との非同期処理。Model は変えず、終わった結果を Msg で送る |
| ドメイン | `model/` | ファイル形式（parse / serialize / render）と Deck の編集・幾何計算 |
| プラグイン | `plugins/<名前>/` | 個々の機能の Msg・update・ツールバー部品。`plugins/builtin.ts` に並べ、起動時に `plugins/host.ts` へ登録する（下記） |
| 公開 API | `plugin-api/` | プラグインが使ってよいものだけ（Model の型、`edit` など、Deck の編集関数）。`API_VERSION` 付き |
| 共通の道具 | `app/helpers.ts` | `edit`（履歴に積む）、`withNewIds`、`currentSlide`、`isBusy` など。update と、`plugin-api` 経由で各プラグインが使う |
| 動く場所の違い | `platform/` | ブラウザ版とデスクトップ版（Tauri）で違うところだけ（ウィンドウのタイトル、閉じる前の確認、アプリの更新）。`index.ts` が起動時に1回選び、ほかは `platform` を呼ぶだけ |
| デスクトップ版の殻 | `src-tauri/` | Tauri v2 の Rust 側（起動するだけ）・ウィンドウの設定・権限（`capabilities/`） |

1. **`src/model/` と `src/app/` は React に依存しない純粋な TypeScript。** ロジックはここに置き、単体テストを書く。`update` は Msg を順に流すだけでテストできる。
   io/ は外の世界とのやり取りだけにし、「どれを書くか・どう選ぶか」の判断は model/ の純粋な関数（例: `imagesToWrite`）にしてテストする（Step 8 audit-1 #2）。
2. **状態を変える唯一の入口は `dispatch(msg)`。** 新しい操作は「Msg を足す → update に case を足す → view から送る」の順で作る。update の `switch` は網羅チェック（`assertNever`）付きなので、扱い忘れは型エラーになる（土台の Msg について。プラグインの Msg は実行時に入るので、各プラグインの中でだけ網羅チェックが効く）。
3. **view に判断を書かない。** 「選択中なら〜」のような分岐は update に置く。view が持ってよいのは、見た目だけの一時状態（画面サイズ、hover）と DOM への参照だけ。
4. **Deck は書き換えずに新しく作る（イミュータブル）。** 編集は `model/commands.ts` の関数で行う。変更していないスライドは同じオブジェクトのまま共有されるので、履歴は古い Deck を取っておくだけで作れ、「どのスライドが変わったか」も参照の比較でわかる。
5. **履歴は「ユーザーの1操作 = 1件」。** ドラッグは `DragStarted` 〜 `DragEnded` で1件。Deck を変える Msg を足すときは、update 内で `edit()`（即1件積む）を使うか、ジェスチャーとしてまとめるかを決める。
6. **例外: テキスト編集中の文字は DOM（contentEditable）が持つ。** 確定時に `TextCommitted` を送る。
   同様に、開いているファイルの上書き保存の宛先（ブラウザ版はファイルのハンドル、デスクトップ版はパス）は、`FileAccess` の実装
   （ブラウザ版 `io/file.browser.ts`・デスクトップ版 `platform/desktopFiles.ts` の `overwriteTargetOutsideModel`）が持つ（Model に入れられない外部資源のため）。
   ブラウザ版では、ファイルのあるフォルダのハンドル（images/ の読み書き。ユーザーが許可したときだけ）も同じく `io/file.browser.ts` が持つ。
   デスクトップ版はフォルダのハンドルを持たず、開いたファイルのパスの隣の `images/` を読み書きする（約束 13）。
7. **新しい id は update が Model の連番（`nextId`）から作る。** model/commands の関数には id を作る関数を引数で渡す。乱数や時刻を使わないので、テストで結果を予測できる。
8. **「何も変わらない」ときは元の Deck をそのまま返す。** 未保存の判定（`deck !== savedDeck`）や空の履歴の防止は、この参照比較に頼っている。
9. **スライドの見た目は `renderSlideHtml` だけが作る。** 画面・サムネイル・書き出しで同じ関数を使い、見た目を一致させる。編集画面だけの表示（空のプレースホルダーの案内など）はプロキシ側に出し、スライド本体には混ぜない。
10. **読み込み→書き出し→読み込み で内容が変わらないこと**（ラウンドトリップ）。ファイル形式に触れる変更では必ずテストする。
11. ライブラリは「自前で書くと難しく、かつ TEA の流れを壊さないもの」に限る（例: react-moveable は対象要素を自分で書き換える前提で相性が悪く、Step 2 で外した）。
12. **外から来る値は、型を信じずに入口で形を確かめる**（下記「外から来る値」）。
13. **ブラウザ版とデスクトップ版の違いは `src/platform/` にだけ書く。** `isTauri()` で分けるのは `platform/index.ts` の1か所（起動時に1回）だけにし、
    hooks・io・components では分岐しない。`@tauri-apps/api` を import してよいのも `platform/` だけ（`eslint.config.js` の `no-restricted-imports` が `src/platform/` の外の `@tauri-apps/*` を落とす）。デスクトップ側はウィンドウを引数で受け取り（`createDesktopPlatform(appWindow)`）、
    テストでは偽物のウィンドウで両方の分岐の振る舞いを固める。本物の API が送るコマンドは `@tauri-apps/api/mocks` で確かめる（`platform/index.test.ts`）。
    Tauri の権限（`src-tauri/capabilities/`）は、platform が送るコマンドを許すものだけを1つずつ書く（`core:default` のようなまとめた権限は使わない。
    外部プラグインもアプリと同じ権限で動くため。audit-1 #1）。足したら `platform/index.test.ts` の「権限 → 許すコマンド」の表も直す
    （capability と表が違う、または platform が表に無いコマンドを送ると、テストが落ちる）。
    Rust 側（`src-tauri/src/`）にはロジックを書かない（テストと TEA の流れを Web 側に保つため）。
    例外は権限の境目だけ: `allow_images_folder_next_to` は、ダイアログで選ばれて fs のスコープに入ったファイルの隣の `images/` だけをスコープに足す
    （渡されたパスがスコープに無い・相対・`.` や `..` を含むなら断る）。外部プラグインも同じ権限で動くので、この確かめは Web 側ではなく Rust 側に置く。
    fs のスコープは capability に書かない（選んだファイルと、その隣の `images/` だけが実行時に入る。次に起動したときは空から）。
    - **ファイルの読み書きの分け方**: `io/fileAccess.ts` の `FileAccess`（`openFile`・`requestFolder`・`readImageFiles`・`saveFile`・`saveExportedFile`）を
      ブラウザ版（`io/file.browser.ts`。File System Access API）とデスクトップ版（`platform/desktopFiles.ts`。dialog・fs プラグイン）が実装し、
      `platform.files` として渡す。`io/file.ts` はその関数を同じ名前で出すだけで、`io/commands.ts` はどちらかを知らない。
      デスクトップ版は本物の API を `platform/desktopFileApis.ts` に閉じ込め、`createDesktopFileAccess(apis)` に偽物を渡してテストする（`desktopFiles.test.ts`。偽物の fs はスコープを守る）。
      デスクトップ版は開いたファイルの隣の `images/` を最初から読むので、`canReadFolder: false`・`folderAlreadyGranted: true` を返す（`canReadFolder` は「フォルダへのアクセスのボタンを出すか」に使われている）。
    - **アプリの更新**: Windows の updater は `install` の中でアプリを `exit` させ、閉じる前の確認を通らない。失うものが無いことは
      `AppUpdateInstallRequested` を受けた update（`app/appUpdate.ts`）だけが決め、`installing` になったときだけ `installAndRestart` を呼ぶ。
      `installing` のあいだは Deck の変更を受けない。ファイルを書く Cmd を足したら `io/fileWrites.ts` の `writeFileUnlessAppIsQuitting` を通す（書きかけで終わらせないため）。
    - **ほかのプロセス**: アプリは同時にいくつも開ける。Tauri のインストーラーは同じ exe のプロセスを強制で終わらせる（`/P` と `/S` では確かめない）ので、
      その前に走る hook（`src-tauri/installer/hooks.nsh`）が、すべて閉じられるまで待つ。hook が先に走ることは、リリースのときに `scripts/release.mjs` が台本で確かめる。
      **アプリを終わらせる・ファイルを置き換える変更では、自分のプロセスの中だけでなく、同時に開いているほかのウィンドウ・プロセスの未保存も確かめる。**
    - **確かめる・知らせる**は `platform.ask`・`platform.tell`（どちらも Promise）を await する。`window.confirm`・`window.alert` を io・platform で使わない。
      dialog プラグインを登録すると `window.confirm` が async に差し替わり、Promise（常に真）が返って `!window.confirm(...)` が素通りになるため。
      `saveFile` の `proceed` も Promise を返す。

README.md は初めて見る人への紹介だけにし、細かい説明は `docs/` に書く: 使い方は docs/usage.md、ファイル形式は docs/file-format.md、プラグインは docs/plugins.md、起動・リリース・構成は docs/development.md。
見た目・ツールバー・見本の資料（`examples/showcase/`）・アイコンを変えたら、`npm run media` で README の画像と GIF を作り直し、一緒にコミットする。

### コメントを書かない（オーナーの決定 2026-11-17）

コード（`src/`・`examples/`・`scripts/`・`src-tauri/` の Rust と `Cargo.toml`・設定ファイル・CSS・HTML・`.github/workflows/`）にはコメントを書かない。見つけたら消す。
読み手が要る情報（なぜそうしているか、ブラウザの癖への対処、外から来る値で確かめないこと など）は、コメント以外で表す:

| 表したいこと | 表し方の例 |
|---|---|
| なぜその値・その分岐か | 名前付きの定数・変数（`CLICK_JITTER_SLIDE_PX`、`const deletedBeforeCurrent = …`） |
| ブラウザの癖への対処 | 名前付きの関数への切り出し（`commitFocusedFieldSoItsBlurArrivesBeforeDragStarts()`、`keepEscapeFromCrossingShadowDomToDeselect(e)`） |
| 欄の意味・単位・約束 | 型の別名（`SlidePx`、`AppOnlyIdNotSavedToFile`、`MoveIfNullElseResizeByHandle`）。別名は構造が同じなので公開している型の形は変わらない |
| 何を確かめて何を確かめないか | 振る舞いを言い表すテスト名（「中身が本当にその形式の画像かは確かめない（…アプリは落ちないため）」） |
| 型で網羅させる表の意図 | 変数名・型（`badValueForEveryPluginFieldOrTypeError: Record<keyof Plugin, …>`） |
| プラグイン作者向けの約束事で、名前・型で表しきれないもの | docs/plugins.md（コードには残さない） |
| 例外の理由（線の例外など） | 方針テストの中の表（`src/ui-policy.test.ts` の `BORDER_EXCEPTIONS`）や GitHub Actions の `name:` |

- 残してよいのは**ツールへの指示**だけ（消すと動作や検査が変わるもの）: `/// <reference …/>`、`eslint-disable…`（ルール名の並びまで）、`@ts-expect-error` / `@ts-ignore`、`/* @vite-ignore */`。
  `@ts-nocheck` は許さない。指示に説明を足さない（`// @vite-ignore: 理由`、`// @ts-expect-error 理由`、`// eslint-disable-next-line x -- 理由` は説明つきのコメントとして落ちる）。
  理由が要るなら、指示を使わずに済む形にするか、名前・テスト名で表す。
- `src/no-comments.test.ts` が、TypeScript のパーサーで本当のコメントだけを数えて確かめている（文字列・テンプレート・正規表現・JSX の文字の中の `//` は数えない）。
  CSS・HTML・ワークフローの YAML（行末の `#` も。引用符の中は数えない）・`src-tauri` の Rust（文字列の中の `//` と `#![…]` の属性は数えない）・インストーラーの hook（`.nsh`）・`Cargo.toml` は単純な一致で確かめる。新しい種類のコードのファイルを足したら、その glob に入るか確かめる。

### 外から来る値（Step 6 の再発防止）

TypeScript の型は、自分たちのコードどうしの約束にしか効かない。外部プラグインや、人・AI が書いたファイルから来る値は
型の確認を通っていないので、型に「Model を返す」と書いてあっても何が来るかわからない。
Step 6 では「外部プラグインの title が文字列でない」「update が {} を返す」「onKey が土台の Msg を返す」で
アプリが落ちる・止まらなくなった（すべて型を信じて使っていた）。

- 外から来る値は `unknown` として受け取り、**入口で1回だけ**形を確かめてから中に入れる。中のコードはもう疑わなくてよい。
- 確かめ方は「画面や update が落ちない最低限」。全部の欄を細かく調べる必要はないが、何を確かめて何を確かめないかを、
  コメントでなく関数名・型・テスト名で表す（例: 確かめないことも「〜までは確かめない（理由）」という名前のテストにして、その振る舞いを固定する）。
- 形が違ったら、アプリを止めずに断る（登録しない・その Msg を無かったことにする）か、読める範囲で読む（ファイル）。理由はコンソールか画面に出す。
- 入口を足したら、下の表に1行足し、**不正な値を入れるテスト**を書く。
  関数を受け取る入口（部品が渡すコールバックなど）では、「関数でない値」と「呼んだら例外を出す関数」の両方を試す。

| 入口 | 来る値 | 確かめる場所 |
|---|---|---|
| 外部プラグインのモジュール | default export・Plugin の各欄 | `plugins/host.ts` の `pluginFromModule` / `validatePlugin`（欄ごとのテストは `host.test.ts` の `badValueForEveryPluginFieldOrTypeError`。Plugin に欄を足すと型エラーで気づける） |
| プラグインの関数の戻り値 | `update` / `onKey` の戻り値 | 登録簿の型 `ReceivedPlugin`（関数の欄の戻り値が `unknown`。どう呼んでも確かめずに使うと型エラー）、例外は `callPlugin` が受け止める → `looksLikeModelEnoughForScreenToRead`（欄がそろい、deck・history・images がオブジェクトで、images の値が Blob。画面が blob: の URL を作るため）/ `looksLikeMsg` |
| プラグインの部品 | `mount` の戻り値、`ctx.dispatch` に渡す値、`ctx.subscribe` に渡す関数 | `components/PluginSlot.tsx`（関数のときだけ呼ぶ）、`plugins/host.ts` の `checkMsgFromPlugin` / `listenerFromPlugin`（`app/store.ts` の `pluginContext` から呼ぶ） |
| 開いたファイル（deck.html） | 人や AI が書いた HTML | `model/parse.ts`（知らない書き方は読める範囲で読む。docs/file-format.md） |
| deck.html の `style` に書かれた `--el-w` / `--el-h` | 人や AI が書いた HTML、プラグインが `updateElement` で渡す `style` | `model/render.ts` の `withoutSizeVariablesWrittenInFile`（名前が文字のまま同じ宣言を描くときに捨てる。`!important` 付きでも捨てる。Deck とファイルには書かれたまま残す）と `sizeVariablesKnownFromRect`（土台の変数を `!important` 付きで一番後ろに書くので、大きさのある要素では、コメントやエスケープを付けて捨てる処理を通り抜けた宣言にも勝つ）。style の末尾が途中で切れていたら（閉じていないコメント・引用符・括弧、末尾の `\`）、`closedLikeCssParserClosesAtEndOfInput` が入力の終わりで CSS が閉じるのと同じに閉じてから土台の変数を足す（土台の宣言が前の宣言に飲み込まれないように。PR #34）。宣言の切り分け（`scanInlineStyleLikeCssParser`）は CSS の字句に合わせ、コメント・引用符（16 進のエスケープの後ろの空白、`\` と改行の行の続きを含む）・括弧・`<!--` を考え、引用符の無い `url(` は名前の頭から `url` のとき（`@url(`・`#url(`・`-url(`・`1url(`・エスケープの直後は除く。`\75rl(` は url）だけにする（jsdom では確かめられないので、ランダムな入力を Edge で描いて確かめた。PR #34）。大きさの無い要素では、名前を文字のまま比べるので、コメントやエスケープを付けて書いたものまでは捨てずに残る（落ちずに見た目が変わるだけ）。テストは `render.test.ts`（「ファイルに書かれた --el-w / --el-h（外から来る値）」） |
| deck.html の img の src | 画像のパス | `model/images.ts` の `isImagePath`（images/ 直下・決まった拡張子だけを管理対象にする。通らないものはただの文字列として残す） |
| images/ から読んだファイル | 人や AI が置いたファイル | `model/images.ts` の `checkImageFile`（File でない・空・画像でない型・50MB 超は読まずに理由をコンソールへ。ほかの画像は読む）。`io/file.browser.ts` と `platform/desktopFiles.ts` の `readImageFiles` から呼ぶ（デスクトップ版は読む前に `fileSize` で大きさを見て、50MB 超は `tooLargeImageReason` で断り、中身を IPC で運ばない） |
| `ImagesAdded` の `images` | フォルダの読み込みとプラグインの部品が送る | `app/update.ts` → `model/images.ts` の `acceptImages`（オブジェクトでない → 何もしない。キーが画像のパスでない・値が Blob でない項目は捨ててコンソールへ） |
| 画像の挿入で受け取るファイル | ファイル選択・貼り付け・ドロップのファイル | `plugins/images/prepare.ts` の `rejectReason`（`checkImageFile` に加えて images/ に置ける MIME 型か）と `measureImage`（読めない・大きさ 0）。だめなファイルは理由をコンソールと alert に出し、ほかは入れる。貼り付けは画像が無ければ横取りしない、ドロップはファイル以外を無視（`plugins/images/events.ts`） |
| `images/Inserted` の `images` | 画像の挿入の部品（外部プラグインの部品からも送れる） | `plugins/images/update.ts` の `acceptInsertions`（配列でない → 何もしない。パスが `isImagePath` を通らない・中身が `Model.images` に無い・大きさが正の有限な数でない項目は捨ててコンソールへ） |
| プラグインの書き出しの形式 | Plugin の `exporters` の各欄、`export` の戻り値 | `plugins/host.ts` の `validateExporters`（配列でない・欄の形が違う・id が重なる → プラグインごと登録しない。欄ごとのテストは `host.test.ts` の `badValueForEveryExporterFieldOrTypeError`。icon の SVG の中身までは確かめない）、`runExporter`（例外・Blob でない値は理由付きで断り、`io/commands.ts` の `exportDeck` が画面に出す） |
| `updateElement` の `style`・`moveElement` の位置 | プラグイン（外部プラグインも `api` から呼べる） | `model/commands.ts` の `styleFromPatch`（文字列でない → 無視して今の style のまま。`left` `top` `width` `height` の宣言は捨てる。CSS として正しいか・ほかの宣言は確かめない）と `moveElement`（整数でない・範囲外 → 何もしない）。テストは `commands.test.ts` |
| `table/Inserted` の `rows`・`cols` | 表の挿入の部品（外部プラグインの部品からも送れる） | `plugins/table/update.ts` の `isWholeCountFromOneTo`（数でない・整数でない・1 〜 8（`MAX_ROWS` / `MAX_COLS`）の外 → 何もしない）。テストは `table.test.ts` |
| `shapes/Inserted` の `shape` | 図形の挿入の部品（外部プラグインの部品からも送れる） | `plugins/shapes/update.ts` の `isKnownShape`（文字列で、`TEMPLATES` に自分のキーとしてあるときだけ挿入する。`toString` など継承したキーは通さない。ほかは何もしない）。テストは `shapes.test.ts` |
| `arrange/Aligned` の `edge` | 配置の部品（外部プラグインの部品からも送れる） | `plugins/arrange/update.ts` の `alignedPosition`（`left` `center` `right` `top` `middle` `bottom` のほかの向き → `null` を返し、何もしない）。テストは `arrange.test.ts` |
| `arrange/Restacked` の `to` | 配置の部品（外部プラグインの部品からも送れる） | `plugins/arrange/update.ts` の `restackedIndex`（`front` `forward` `backward` `back` のほかの値 → `null` を返し、何もしない。`toString` などの文字列・数・オブジェクトも同じ）。テストは `arrange.test.ts` |
| `search/*` の `query`・`replacement` | 検索と置換の部品（外部プラグインの部品からも送れる） | `plugins/search/update.ts` の `isSearchText`（空でない文字列。外れたら3つの Msg のどれも何もしない）と `isReplacementText`（文字列。空も可。外れたら `search/Replaced`・`search/AllReplaced` は何もしない）。知らない type も何もしない。テストは `search.test.ts`（「外から来る値（部品が送る Msg の文字）」） |
| `format/*` の色・大きさ・揃え | 書式の部品（外部プラグインの部品からも送れる） | `plugins/format/update.ts` の `isHexColorOrClear`（`#rrggbb` か `null`）・`isFontSizeOrClear`（1 〜 1000 の整数か `null`）・`TEXT_ALIGNS`（`left` `center` `right` だけ）。`format/Toggled` の `style` と `format/ColorSet` の `target` も知っている値だけを受ける。どれも外れたら何もしない（`restyled` が `null` を返す）。テストは `format.test.ts` |
| 更新の latest.json | 新しい版の番号 | `platform/desktopUpdates.ts` の `isVersion`（版の形で 40 文字まで。外れたら更新が無いのと同じに扱い、理由をコンソールへ）。説明（notes）は読まない。インストーラーが本物か・その版として署名されたかは、プラグインが公開鍵と `requireSignedVersion` で確かめる。テストは `desktopUpdates.test.ts` |
| プラグインが変える `appUpdate` と `AppUpdate…` の Msg | 外部プラグインの update の戻り値・部品の dispatch | `plugins/host.ts` の `withAppUpdateThatPluginsCannotChange`（元に戻す）と `checkMsgFromPlugin`（断る）。テストは `app/appUpdate.test.ts` |

**残している穴**: 部品が土台の Msg（`Undo` など）を dispatch したとき、type の形は確かめるが、中身（`DeckLoaded` の deck など）は確かめない。
外部プラグインは「信頼できるものだけを入れる」前提なのでここまでにしている。

## プラグインの足し方（plugins/）

新しい機能（図形、書式、整列、書き出しなど）は、土台（`app/`・`components/`）を触らずにプラグインとして `src/plugins/<名前>/` に作る。
並列で複数のエージェントが作業しても、触るファイルが重ならないようにするため。手本は `plugins/shapes/`。

### 仕組み

- **プラグインホスト**（`plugins/host.ts`）: 実行時に `registerPlugin(plugin, source)` で登録する。有効・無効の切り替え、取り外しもここ。
  同梱のプラグインも、起動時（`main.tsx` → `plugins/builtin.ts`）に外部のプラグインと同じ仕組みで登録する。
- **公開 API**（`plugin-api/index.ts`）: プラグインが使ってよいものだけ。**プラグインは `app/`・`model/` を直接 import せず、ここから import する。**
  API を変えるときは `API_VERSION` を上げる（足しただけならマイナー、消した・意味を変えたならメジャー）。
- **部品は UI フレームワークに依存しない形**（`PluginView`: `mount(container, ctx) => unmount`）。
  同梱のプラグインは React で書き、`plugin-api/react.tsx` の `reactView(部品)` で包む。部品は props で `model` と `dispatch` を受け取る。
- **プラグイン自身の状態**は `model.plugins[名前]`（`getPluginState` / `setPluginState`）。保存せず、元に戻すの対象にもならない。
- プラグインの `update` / `onKey` が例外を出しても、ホストが受け止めて Model をそのまま返す（コンソールに出る）。
- 外部プラグイン（`examples/sticky-note/` が手本）は `io/plugins.ts` が `import()` で読む。アプリと同じ権限で動くので、**信頼できるものだけを入れる**前提。
- **host を変えるときは、プラグインから受け取る値をすべて「外から来る値」として扱う**（上記「外から来る値」）。
  `Plugin` に欄を足す・プラグインの関数を新しく呼ぶなら、host で形を確かめ、不正な値のテストを足す。

### ファイル構成（`plugins/shapes/` を手本にする）

| ファイル | 中身 | 守ること |
|---|---|---|
| `plugins/<名前>/update.ts` | Msg の型と update（純粋関数） | React・store を import しない。`plugin-api` だけを使う |
| `plugins/<名前>/plugin.ts` | `Plugin` としてまとめる（`name`・`apiVersion`・`title`・`update`・任意で `onKey`・`toolbar`） | `name` は Msg の接頭辞と一致させる（ずれると Msg が届かず、コンソールに警告が出る） |
| `plugins/<名前>/*.tsx` | ツールバーなどの部品（任意） | **store を import しない。** `PluginViewProps`（`model` と `dispatch`）を props で受け取る |
| `plugins/<名前>/style.css` | 部品のスタイル（任意） | 部品の .tsx から `import './style.css'`。土台の `index.css` には書かない。クラス名は `<名前>-` で始める |
| `plugins/<名前>/*.test.ts` | テスト | 下記 |

store を import してはいけない理由: `app/update → plugins/host` はプラグインを import しないが、
部品が store を import すると `store → update → …` の輪に入りやすく、読み込み順で壊れる（Step 5 の監査で実際に再現した）。
store とのつなぎは `reactView` と `PluginSlot`（ctx）が受け持つ。

### 手順

1. **Msg を決める。** type は必ず `"<名前>/<出来事>"`（例: `'shapes/Inserted'`）。土台の Msg と区別するため `/` を含める。
   Msg の型は `interface` ではなく `type` で書く（`PluginMsg` に当てはまるのは type で書いた型だけ）。
   `dispatch` に渡す Msg の type の綴りは、プラグインをまたいでは型で確かめられない。部品からは自分の Msg の型を付けて送る。
2. **update を書く。** `(Model, あなたの Msg) → Model` の純粋関数。
   - Deck を変えるなら `edit()` を通す（履歴に1件積まれ、未保存の判定も正しくなる）。
   - 新しい id は `withNewIds()` で作り、返す Model の `nextId` を更新する。
   - ドラッグ中・編集中に Deck を変えないよう `isBusy()` を確認する。
   - Deck の変更自体は `plugin-api` の関数（`insertElement` など、中身は `model/commands.ts`）で行う。
     足りない関数は `model/commands.ts` に追加し（テストも書く）、`plugin-api` に公開して `API_VERSION` のマイナーを上げる（下記「土台を触ってよいとき」）。
3. **必要なら部品を書く。** 部品は `model` を読み、`dispatch` で Msg を送るだけにする。判断は update に書く。
4. **キー操作が要るなら `onKey`。** 土台が扱わなかったキーだけが、有効なプラグインに登録順で回ってくる。Ctrl 系のキーは、Model が変われば
   ブラウザ標準の動作（ブックマーク等）が自動で止まるので、土台の `useKeyboard.ts` は触らなくてよい。
5. **登録する。** `plugins/builtin.ts` の import の並びに1行、`builtinPlugins` の配列に `xxx,` の行を1行足すだけ（配列の並び順がツールバーの並び順）。
   並列で作業すると、これらの行が衝突する。**解消するときは両方の行を残す。**
6. **テストを書く。** `plugins/<名前>/*.test.ts`。**ファイルの先頭で自分の `./plugin` を import し、`registerPlugin(xxx, 'builtin')` で登録する**
   （テストは `main.tsx` を通らないため。テストファイルごとに登録簿は空から始まる）。あとは土台の `update` に Msg を流せば届く。
   自分のプラグインを最初に import するのは、プラグインを作る人が自然に書く順番で循環 import が無いことの確かめも兼ねるため。
   手本は `plugins/shapes/shapes.test.ts`。
7. **ブラウザで確認する**（下記「ブラウザでの動作確認」）。部品を足したなら、少なくともボタンを押して Model が期待どおり変わることと、
   プラグインの一覧で無効→有効にしても部品が動くことを見る。
   要素の見た目を作る・変える（`style`・`clip-path`・SVG など）なら、Model だけでなく**描いた結果**も確かめる（PR #23 の再発防止。
   三角形・星・吹き出しに入れた文字が図形の外に出て `clip-path` に切られ、見えなかった。shapes-more audit-1 #1）:
   - 文字を入れられる要素では、文字を打って、その文字が要素の輪郭の内側に見えることを確かめる。スクリーンショットに加えて、
     Shadow DOM の `elementsFromPoint` などで、文字の範囲（`Range.getBoundingClientRect()` など）の四隅がその要素に当たるかを調べる。
   - 挿入した直後の選択枠（`model.boxes` の測った大きさ）が、テンプレートの大きさと同じであることを確かめる。
   - 文字を入れられる要素では、文字の途中を太字にした文字（Ctrl+B）と、書式付きの文字を貼り付けたとき、複数行の文字でも、描いた結果を確かめる（PR #28 の再発防止）。
   - 浮かぶパネル（ポップオーバー）を足したら、幅 1280・1100 と狭い幅（例: 400）で開き、`document.documentElement.scrollWidth` が `innerWidth` を超えないこと
     （横スクロールが出ないこと）と、中のボタンや入力欄が窓の中に見えることを、`page.screenshot` と寸法を測って確かめる。
     ほかの浮かぶパネル（プラグインの一覧など）と一緒に開いたときに、互いに隠さないことも見る（PR #29 の再発防止）。
   - パネルを足す・z-index や置き方を変えるなら、ほかのパネル（表のピッカー・色のパレット・検索・プラグインの一覧）を開いたままにした組み合わせと、
     ツールバーを広げた状態（配置のボタンを開く）・閉じた状態を、幅 1100・1280・1400・400 で確かめる。パネルの中のボタンやマスの中心を
     `elementFromPoint` で調べてどれも自分に当たること、ボタンが窓の右端に来る幅でも `scrollWidth` が `innerWidth` を超えないことを見る
     （main の合流の確認 #1・#2 の再発防止。上下の決まりは `src/ui-policy.test.ts` の `LAYER_OF_EVERY_Z_INDEX`、窓に収める処理は各プラグインの `insideWindow.ts`）。

### 土台を触ってよいとき

- `plugin-api` に無いものが要る（例: Deck の新しい編集関数）→ `model/commands.ts` などに足し、`plugin-api/index.ts` から公開して `API_VERSION` のマイナーを上げる。
- 新しいファイル形式を足す → `model/` の parse / serialize と docs/file-format.md を更新し、ラウンドトリップのテストを書く。
- どちらも、そのプラグインの作業とは**別のコミット**にし、理由を書く。並列で作業しているなら、制御役に先に知らせる
  （`plugin-api/index.ts` と `API_VERSION` は並列の作業で衝突しやすい。共有面の変更は土台の PR として先に単独で出す。下記「PR の分け方と積み重ね」）。
- 操作をまたいで覚える値（例: 「書式のコピー」で写した書式）は、土台を触らずに `model.plugins[名前]` に持つ。
  部品の開閉のような見た目だけの状態は、部品の中に持つ。

### 合流（制御役の仕事）

- docs/usage.md の「操作」の表は、各プラグインのブランチでは更新しない。プラグインの PR がマージされた後、制御役が作業役に表をまとめて更新させ、
  ふつうのタスクと同じ作業ループで PR にする（文書だけの変更でもループの監査役がレビューし、PR・CI の監査役が確かめる）。同じ表を並列で書き換えると衝突するため。
- プラグインの PR がそろってマージされたら、制御役が**合流の確認のために新しい PR・CI の監査役を1人起動し**、main の先頭で `npm run check` とブラウザ確認を通させる
  （CI は PR ごとにしか見ていないため。手順は `.claude/agents/pr-auditor.md`「合流の確認（PR なし）」）。
  失敗したら CI の失敗と同じく、作業役の修正と再発防止策にする（修正はふつうのタスクとして作業ループに乗せる）。

## UI の方針（オーナーの好み。すべての画面とプラグインの部品に適用）

- **境界は線（border）で作らない。** 領域の区切りは背景の色差と余白で表す。
  例外: 入力欄の枠のように「ここに入力できる」を示すもの、キャンバス上の選択枠（操作の対象を示すもの）は線でよい。
- **ボタンはアイコンだけにせず、短い文字のラベルを付ける**（オーナーの決定 2026-12-18。アイコンとツールチップだけでは、使おうとしたときに何のボタンか分からなかったため）。
  ラベルはアイコンの下に小さな文字で出す（`.icon-button-label`）。何をするかが分かる 2〜5 文字ほどの言葉にし、ショートカットや長い説明はツールチップ（`title` 属性）へ。
  読み上げの名前は目に見えるラベルにする（`aria-label` で別の名前を付けない）。開閉で出るボタンや、パネルの中のボタンも同じ。
  例外は、見た目そのものが選ぶ対象のボタン（色のパレットの色の見本 `.format-swatch`・表のピッカーのます目 `.table-picker-cell`）だけで、ラベルの代わりに `aria-label` を付ける。
  例外を足すときは、`src/ui-policy.test.ts` の `BUTTONS_WHOSE_LOOK_IS_THE_CHOICE` にクラス名と理由を1行足す（この一覧と表は1対1にする）。
- 色は `index.css` の `:root` に CSS 変数としてまとめ、部品ごとに色を決め打ちしない（プラグインの部品も同じ変数を使える）。
- プラグインの部品も同じ見た目にする。共通のクラス名（docs/plugins.md の「部品の見た目」）を使う。
- アイコンは `lucide-react`（同梱の部品）。アイコンのボタンは `plugin-api/IconButton.tsx`（`label` が必須）を使う。アプリの部品も同梱のプラグインも同じ部品を使う。
- `src/ui-policy.test.ts` が、src の CSS と `components/`・`plugins/` を読んで上の方針（線・色の変数・`.button` / `.icon-button` の背景の上書き・IconButton）を確かめている。
  ツールバーを描いて開閉のボタンをすべて開き、ツールバーとパネルの中のボタン（クラスを問わない）と `.icon-button` がどれも目に見える文字を持つこと（同梱のプラグインと見本の外部プラグインも。例外は上の表だけ）も確かめる。
  線を例外として使うときは、`src/ui-policy.test.ts` の `BORDER_EXCEPTIONS` に「ファイル セレクタ → 宣言」と理由を1行足す（宣言1つごと。同じセレクタに別の線を足すと落ちる。CSS にはコメントを書かない）。
  共通クラスの背景を場所ごとに変えるときは `:where(…) .button` のように詳細度を上げない形で書く（詳細度の高い上書きは、後に書いた hover・無効・押下中の色を消す）。

## ブラウザでの動作確認

開発用の依存に `playwright-core` が入っている（ブラウザは付いてこないので、PC の Edge を使う）。
`chromium.launch({ channel: 'msedge', headless: true })` で起動する（手本は `scripts/media/browser.mjs`）。
起動に失敗するときは、Edge をデバッグポート付きで起動して `chromium.connectOverCDP('http://127.0.0.1:9333')` で接続する。
Edge が IPv6（`::1`）だけで待ち受けることがある。つながらないときは `http://[::1]:9333` を試す。
前のセッションの Edge が同じポートに残っていると、接続がタイムアウトする。そのときは古い Edge を止める。

```
msedge --headless=new --remote-debugging-port=9333 --user-data-dir=<一時ディレクトリ> about:blank
```

ファイル・フォルダのピッカーを使う機能も、ヘッドレスで確かめられる（Step 8 audit-1 #3）:
`page.addInitScript` で `showOpenFilePicker` / `showSaveFilePicker` / `showDirectoryPicker` を、`navigator.storage.getDirectory()`（OPFS）で作った
本物のハンドルを返す関数に差し替える。差し替えはアプリのスクリプトより先に入れる（`io/file.browser.ts` の `canWriteImageFiles` などは読み込んだときに決まるため）。
`alert` / `confirm` は `page.on('dialog')` で受ける（または同じ addInitScript で差し替える）。スクリプトは一時ディレクトリに置き、リポジトリには入れない。

オーナーの画面とファイルを守るための約束（並列の作業で起きた事故の再発防止）:
- **撮るのは `page.screenshot`（webview・ヘッドレスのページの中身）だけ。** 画面全体も、ウィンドウの矩形を画面から切り抜く方法も使わない（前面にほかのウィンドウがあると、それが写る）。
- **デスクトップ版（`npm run tauri dev`）で、ネイティブの保存・開くの画面を自動で操作しない。** 確かめに使うファイルは、決めた試しのフォルダ
  （例: `C:\tmp\slide-studio-tauri-test\`）だけに置く。オーナーのフォルダ（ドキュメント・OneDrive・デスクトップなど）には触れない。
- **並列の作業役は、一時ファイル（コミットメッセージ・Edge の `--user-data-dir`・確かめのスクリプトなど）を自分専用のフォルダに置く。**
  ほかの作業役と同じ名前のファイルやプロファイルを使うと、互いに上書きする。
- **並列の作業役は、自分の worktree の絶対パスだけで読み書きする。** main のチェックアウト（`C:\workspace\slide-studio`）やほかの worktree には書かない
  （相対パスや、別のチェックアウトを指すパスで書くと、ほかの作業を壊す）。

## 役割（オーナーの決定 2026-11-17）

監査役は「ループの監査役」と「PR・CI の監査役」の2つに分ける。メインのエージェントは制御役だけを務め、承認の判断はしない。

| 役 | やること |
|---|---|
| メイン（制御役） | タスクの分解と受け入れ基準、エージェントの起動と受け渡し、git と gh の操作（push・PR の作成と本文の投稿・例外のマージ（条件は下記）） |
| 作業役 | 実装、指摘や CI 失敗の修正、再発防止策 |
| ループの監査役（タスクごとに1人） | 差分のレビューと再発防止策を判定する。両方承認したら、PR の本文の案を書いてメインに PR の作成を依頼する |
| PR・CI の監査役（PR ごとに1人） | ループの経緯を知らないまま、main に入る差分と CI を監査する。CI が落ちたら作業役に返して直させ、「なぜループで捕まらず CI で初めて落ちたか」の再発防止策も作らせて判定する |

- **だれが務めるか**: 制御役はメインのエージェント。ほかの3つはサブエージェントで、制御役が起動する。
  - 作業役: 並列なら git worktree ごとに1人。push・PR の操作・main の操作はしない。
  - ループの監査役: `.claude/agents/auditor.md`。**タスクごとに1人**で、差し戻しの往復・再発防止策のレビュー・PR の本文の案まで同じ監査役が続けて担当する（制御役は同じサブエージェントに続きを送る）。
  - PR・CI の監査役: `.claude/agents/pr-auditor.md`。**PR ごとに1人**。ループの経緯（やり取り・ループの監査役のレビュー）を知らないことが要点なので、渡すのは PR の番号（またはベースとブランチ）と受け入れ基準だけ。
- **取り次ぎ**: サブエージェントは別のサブエージェントを起動できないので、監査役 → 作業役の指摘・指示と、作業役 → 監査役の対応は制御役が中継する。
  **中継は内容を変えずに渡す**（要約・取捨選択・自分の意見の追加をしない）。
- **git と gh の書き込みは制御役だけ。** 監査役の結果を PR にコメントとして残すのも制御役（監査役が返した文面のまま投稿する）。
- **`pr-ci-audit` の印を付けるのも制御役**（`gh api …/statuses`。条件は「作業ループ」7。表の「git と gh の操作」に含まれる）。
- **監査役（どちらも）は、コードを直さない**（直すのは作業役）。例外として、ループの監査役はレッドテスト（下記）を書いてよい。
- 承認の判断は監査役だけがする。制御役は、作業役の報告や CI の結果を見て「承認」と書かない（PR #4 の再発防止）。
- **マージは原則として所有者（人間）がする。** 制御役がマージしてよい例外の条件（オーナーの決定 2026-11-17）:
  - 制御役がマージしてよいのは、PR・CI の監査役が承認した、**依存の更新と文書だけの PR**（アプリの動きを変えないもの。
    例: npm audit の依存更新、docs/ の表の更新、AGENTS.md の変更）。それ以外の main へのマージは所有者がする。
  - 当てはまるかは PR・CI の監査役が報告の「PR の種類」に書く。判断に迷う PR（コードと文書が混ざる等）は、制御役がマージせず所有者に回す。
  - 例外のマージでも、`check-body` と `pr-ci-audit` の両方が緑になってからマージする（上記「コマンド」の main のブランチ保護。印を省いてマージしない）。

## 作業ループ

```
タスク（制御役）─▶ 作業役: 実装・テスト・コミット ─▶ ループの監査役: レビュー ─差し戻し─▶ 作業役: 修正（最大3往復）
                                                          │承認
                                                          ▼
                              再発防止策（作業役が作る → 同じループの監査役が判定。同じく最大3往復）
                                                          ▼
                              PR の作成依頼（ループの監査役が PR の本文の案を書く）
                                                          ▼
                              push と PR の作成（制御役。本文は案のまま）
                                                          ▼
                              CI と差分の監査（PR・CI の監査役。経緯を知らない）─CI 失敗・指摘─▶ 作業役: 修正＋再発防止策
                                    │問題なし                         ▲                              │
                                    │                                 └─ 制御役が push ◀─ PR・CI の監査役が判定
                                    ▼ マージしてよい（確かめたコミットの完全な SHA つき）
                              制御役: PR のベースが main で、先頭がその SHA と同じか確かめる ─違う─▶ 印を付けずに PR・CI の監査役へ戻す
                                    │どちらも満たす
                                    ▼
                              制御役: pr-ci-audit の印（success）を付け、監査役の文面を PR にコメント
                                    ▼
                              check-body と pr-ci-audit が緑 ─▶ 所有者がマージ（例外は制御役）
```

監査役と作業役の間のやり取りは、すべて制御役が内容を変えずに中継する（上記「役割」）。

1. **タスク**（制御役）: タスクを分け、受け入れ基準を決めて作業役に渡す。渡すもの: 目的、受け入れ基準、作業するブランチ（と worktree）、触ってよい範囲。
2. **実装**（作業役）: 変更を書き、`npm run typecheck`・`npm run lint`・`npm test`（とブラウザ確認）を通してコミットする。
3. **レビュー**（ループの監査役）: 制御役が、そのタスクのループの監査役（`.claude/agents/auditor.md`）を起動し、受け入れ基準と
   差分の範囲（`git diff <ベース>..<ブランチ>`）を渡す。ループの監査役は auditor.md の観点と形式で判定（承認 / 差し戻し）する。
   差し戻しなら指摘番号ごとに作業役へ返し（制御役が中継）、作業役は直すか、採用しない理由を書く。
   再レビューは、新しく起動せず**同じ監査役**に続きを送る（4・5 も同じ）。
   - **変更の大きさでレビューを省かない。** lockfile だけ、文書だけの変更でも、同じ観点と形式でレビューする。
   - 検証結果（vitest / tsc / eslint）は、**ループの監査役が自分で再実行した結果**を書く。作業役の報告や CI の結果を写さない。
   - 理由: PR #4（lockfile だけの依存更新）で、レビューをせずに本文へ「差し戻しなしで承認しました」と書いた。
     手順が文書にしか無く、飛ばしても止まらなかったため、PR の本文にレビューの記録を求め、CI で確かめるようにした（下記「PR の本文」）。
4. **再発防止策**（オーナーの決定 2026-11-16）: 承認が出たら、そのステップの指摘について、**同じ種類の誤りを次に起こさない仕組み**を作る。
   - 指摘ごとに「原因の種類」を一言で言い、その種類に効くものを選ぶ。
   - 効く順に: ① 型・テスト・lint・CI で機械的に気づける形 ② AGENTS.md に約束を書く ③ auditor.md / pr-auditor.md のチェック項目。①を優先し、②③で補う。
   - 重すぎるもの（毎回の作業を大きく遅くする手順、1件のための全体の作り替え）は避ける。原因が一回きりなら「策なし」とし、理由を残す。
   - 作業役が作り、ループの監査役が判定する（auditor.md「再発防止策のレビュー」）。コミットは修正とは別にする。
5. **PR の作成依頼**（ループの監査役）: レビューと再発防止策の両方を承認したら、下記「PR の本文」の型で本文の案を書き、制御役に PR の作成を依頼する
   （「監査役のレビュー」の節は、最終回のレビューのもの）。返す前に、案を環境変数 `PR_BODY` に入れて `node scripts/check-pr-body.mjs` に通し、
   合格（exit 0）を確かめる（pr-review-record と同じ検査。PR を開いてから初めて落ちるのを防ぐ）。
6. **push と PR の作成**（制御役）: ブランチを push し、ループの監査役の案のまま PR を Open する。本文に手を加えない
   （直すべき所があれば、ループの監査役に戻す。PR を開いた後に pr-review-record が落ちたときも同じ。7 を参照）。
7. **CI と差分の監査**（PR・CI の監査役）: CI（`ci.yml` と `pr-review-record.yml`）が終わったら、制御役が PR・CI の監査役（`.claude/agents/pr-auditor.md`）を起動し、
   **PR の番号（またはベースとブランチ）と受け入れ基準だけ**を渡す。ループのやり取りやレビューの結果は渡さない（判断が引きずられるため）。
   - PR・CI の監査役は、main に入る差分（`gh pr diff`）・CI（`gh pr checks`）・PR の先頭のコミットでの手元の `npm run check` を見る。
     PR の本文のうち、やり取りの要約と「監査役のレビュー」の節は読まない。本文の記録が揃っているかは CI（pr-review-record）が機械的に確かめる。
   - **pr-review-record だけが落ちたとき**（本文の記録が足りない）は、作業役には返さない。本文の案を書いたのはループの監査役なので、
     PR・CI の監査役は失敗のログ（足りない項目の一覧）と原因の種類を制御役に返し、制御役がループの監査役に本文の案の直しを依頼する。
     直した案で制御役が PR の本文を差し替えると、pr-review-record が走り直す。再発防止策は、ループの監査役の手順（5 の CLI に通す）で足りるかを
     PR・CI の監査役が判定し、足りなければ策を作業役に作らせる（下の項目と同じ流れ）。
   - それ以外で CI が落ちた（`ci.yml`）・指摘があるときは、作業役への指示を返す（制御役が中継）。作業役は修正に加えて、**「なぜループで捕まらず CI で初めて落ちたか」の再発防止策**も作る
     （例: ループでは Windows で動かしていて Linux との差を見ていない、手元の node_modules が古い、レビューで check を再実行していない）。
     PR・CI の監査役が判定し、承認されたら制御役が push して 7 をやり直す（同じ PR なら同じ PR・CI の監査役に続きを送る）。
     一過性のもの（フレーキー、環境要因）が疑われるときは、PR・CI の監査役の依頼で制御役が CI を再実行して確かめる。
   - 問題が無ければ、PR・CI の監査役は「マージしてよい」と判定し、**確かめたコミットの完全な SHA** とコメントの文面を制御役に返す。
   - **印を付ける**（制御役）: `gh pr view <番号> --json baseRefName,headRefOid` で、PR のベースが `main` で、先頭が報告の SHA と同じかを確かめる。
     - どちらも満たすなら、その SHA に `pr-ci-audit` の印を付け、監査役の文面をそのまま PR にコメントする:
       `gh api repos/dOtOb9/slide-studio/statuses/<SHA> -f state=success -f context=pr-ci-audit -f description="PR・CI 監査: マージしてよい"`
     - 先頭が違えば（監査の後に push があった等）、印を付けずに PR・CI の監査役へ戻し、今の先頭で監査をやり直してもらう。
     - ベースが main でなければ（スタックの上の層）、印を付けない。下の層がマージされてベースを main に付け替えた後に、監査をやり直してから付ける
       （下記「PR の分け方と積み重ね」）。
     - 印を付けるかどうかは、監査役の判定・SHA の一致・ベースが main であることの3つだけで決める。制御役が自分の判断で印を付けたり、別の SHA に付けたりしない。
     - 新しく push したら先頭が変わり、印は外れる（付け直すのは、監査をやり直して「マージしてよい」が出た後だけ）。
8. **マージ**（所有者）: `check-body` と `pr-ci-audit` の両方が緑になってから、所有者がマージする（main のブランチ保護で、緑になるまでマージできない）。
   依存の更新と文書だけの PR は、同じく両方が緑になってから制御役がマージしてよい（上記「役割」）。

### 差し戻しの数え方

| 種類 | 数え方 |
|---|---|
| CI の失敗（型エラー、テストの失敗、環境要因など機械的なもの） | 往復に**数えない**。PR・CI の監査役が切り分けて返す。ただし**原因の種類（なぜループで捕まらなかったか）を毎回記録し、再発防止策を作る**（フレーキー・一過性の環境要因など一回きりのものは「策なし」とし、理由を残す） |
| 同じ CI の失敗が、直した後も再発した | 機械的な失敗とみなさない。収束していない兆候として**エスカレーション** |
| レビューの指摘による差し戻し（設計・仕様の問題。どちらの監査役でも） | **最大3往復** |
| 種類を問わない総イテレーション | 目安 **10回**。超えたら人間に上げる（数えるのは制御役） |

CI の失敗の原因の種類と策（または「策なし」の理由）は、PR・CI の監査役の結果に書き、制御役が PR へのコメントとして残す。

### エスカレーション（エージェント同士で決着させない）

次のときは、監査役（どちらでも）・作業役・制御役の間で決めず、**要約と選択肢を作って人間に上げ、停止する**。
要約と選択肢は、そのことに当たった監査役が書く（制御役は判断を足さずにそのまま公開する）。往復の数の超過は制御役が気づき、最後の監査役の報告を添えて上げる。
- レビューの差し戻しが3往復を超えた
- どちらにも正当な理由があるトレードオフに当たった
- 仕様と現実の矛盾、スコープが広がる兆候など、想定外のことが起きた
- 外部サービスの契約・アカウント作成・費用が発生しうる判断（比較をまとめて上げる）

上げ方: 制御役が、ブランチ（コミット）があれば **Draft PR**、まだコードが無ければ **Issue** で公開する。本文は下記「PR の本文」と同じ構成で、**先頭に「人間への質問と選択肢」**を置く。

### PR の本文

本文を書くのは**ループの監査役**（承認したときに返す「PR の作成依頼」）。制御役はそのまま PR に使う。

1. 受け入れ条件のチェック結果
2. 最終的な実装の説明
3. 監査役のレビュー（ループの監査役の、`.claude/agents/auditor.md`「報告の形式」の検証結果・指摘・判定。往復したなら最終回のもの）
4. ループの監査役・作業役のやり取りの要約（全文ではなく、論点と決着だけ）
5. 残件

末尾に、ハーネスが指定する PR の署名行を付ける。

PR・CI の監査役の結果は本文に足さず、PR への**コメント**で残す。PR・CI の監査役が文面を返し、制御役がそのまま投稿する
（`.claude/agents/pr-auditor.md`「マージ可のコメント」）。PR を開いた後の修正（CI の失敗への対応など）の記録も、そのコメントに書く。

分担: 本文の記録（ループの監査役のレビュー）が揃っているかは CI が機械的に確かめ、PR・CI の監査役はそれを読まずに差分と CI を見る。

**CI（`.github/workflows/pr-review-record.yml`）が 3 を確かめる**（ループの監査役のレビューの記録があるか）。次の4つの原則で検査し、外れると落ちる（本文を直すと走り直す）。
1. **節**: `監査役のレビュー` を含む見出し（`##` か `###`）の節の中だけを見る。節の外に書いた記録は数えない。
2. **画面**: GitHub の画面でどう見えるかで判断する。表示されない所（HTML コメント `<!-- … -->`）や、引用として見える所（``` や ~~~ のコードブロック）は数えない。
3. **検証結果**: 節の中の `vitest:`・`tsc:`・`eslint:` それぞれに、自分で実行した結果がある（空や「…」だけ、「未実行」「CI を参照」「省略」「作業役の報告どおり」なども不可）。
4. **判定**: 節の中に `判定` の行か見出しがあり、中身が「承認」の語そのもの（記号の揺れは許す）。「承認しない」「未承認」「承認（差し戻しなし）」なども落ちるので、
   判定の欄には「承認」とだけ書き、経緯は「やり取りの要約」へ。

検査の抜け道を見つけたら、具体例だけを塞がず、どの原則に当たるかを決めて、その原則に当たる別の書き方も洗う
（テスト `scripts/check-pr-body.test.mjs` も原則ごとにまとめてある。どれにも当たらなければ原則を足す。PR #5 pr-audit-1 の再発防止）。

Draft の PR は対象外（エスカレーションでは、レビューが終わる前に Draft で出すことがある）。Draft を外すと確かめる。
**PR の中の変更で検査そのものが変わる**（pull_request では PR 側の `pr-review-record.yml` と `scripts/check-pr-body.mjs` が使われる）。
これらに触れる PR は、検査を弱めていないかを PR・CI の監査役が必ず確かめる（`.claude/agents/pr-auditor.md`「見る観点」4）。
CI が確かめられるのは「欄が埋まっているか」まで。中身が本当に自分で実行した結果かは、ループの監査役が守る（上記「作業ループ」3）。
加えて、PR・CI の監査役が経緯を知らないまま差分と CI と手元の `npm run check` を見るので、レビューを飛ばした変更の問題もそこで捕まえられる（「作業ループ」7）。

本文の型（「…」を埋めて使う。「…」のまま出すと CI が落ちる）:

```markdown
## 受け入れ条件
- [x] …

## 実装の説明
…

## 監査役のレビュー
### 検証結果
vitest: … / tsc: … / eslint: …

### 指摘
（無ければ「指摘なし」）

### 判定
承認

## やり取りの要約
…

## 残件
…
```

### PR の分け方と積み重ね（スタック）

- **プラグイン単位で分け、独立した PR にする**のが基本。
- `plugin-api`・`plugins/host.ts`・`app/` など共有面への変更は、**土台の PR として先に単独で出す**。
- やむを得ず依存するときは PR を積み重ねてよいが、**2層まで**（ベースが main の PR と、その上の PR）。
  3層が要るなら、積み増さずにタスクを分ける。
- 各層は単独で CI が緑であること（CI はベースが main でない PR でも走る）。
- マージは下の層から。土台がマージされたら、制御役が上の層のベースを main に付け替え、PR・CI の監査役が CI と PR を確かめ直す（「作業ループ」7）。
  上の層には、ベースが main でない間は `pr-ci-audit` の印を付けない。印を付けるのは、付け替えた後の監査で「マージしてよい」が出てから。
  付け替える前の監査は印の条件にならない（付け替えで main に入る差分が変わりうるため）。
- ブランチ名: `step-<番号>-<内容>`、`plugin/<名前>`、`chore/<内容>`、`fix/<内容>`。

### セッションの区切り

- 切りの良いところ（PR を出した、エスカレーションした）で、制御役は**次のセッション用のプロンプト**を作って止まる。
  中身: 現状（開いている PR と、そのベース・CI・状態）、次にやること、守る約束（このファイル）への参照、環境の注意。
- 次のセッションは、そのプロンプトと、関係する PR の状態（マージ済み／コメント付き）から再開する。
  PR にオーナーのコメントがあれば、それを最優先のタスクとして扱う。

### レッドテスト

- ループの監査役は、バグの指摘に再現テストを添えてよい（PR・CI の監査役はファイルを書かない。再現の手順を指示に書く）。ファイルは**新規作成のみ**で、名前は `src/**/<対象>.red.test.ts`（既存のファイルは編集しない）。
- 報告の各指摘に、対応するレッドテストのファイル名とテスト名を書く。
- 作業役は修正してレッドテストを通す（グリーンにする）。通ったら、内容を通常のテストファイルへ移すか、`.red` を外した名前に変えて、修正と同じコミットに入れる。`.red.test.ts` をリポジトリに残さない。
- 作業役がその指摘を採用しない場合は、理由を添えてレッドテストを削除する（ループの監査役は再レビューで理由を判断する）。
- ループの監査役は、作業役のブランチ（worktree）にレッドテストを未コミットのまま置き、制御役を通じて作業役に渡す。コミットするのは作業役。

## コミットの分け方

1つのステップを1コミットにまとめず、**意味のある単位ごとに分ける**。履歴を読めば「何を作り、監査で何を直したか」が追えるようにする。

- 機能の実装: 独立して説明できる単位ごとに1コミット（例: モデルの関数とテスト / それを使う UI）。
- 監査での修正: 指摘への対応は実装とは**別のコミット**にし、どの指摘への対応かを書く。
- 再発防止策: 監査での修正とも**別のコミット**にし、どの指摘（原因の種類）への策かを書く。
- 開発プロセスや文書だけの変更（AGENTS.md など）は、コードと混ぜずに別コミット。
- 各コミットの時点で vitest / tsc / eslint が通ること。

メッセージの書き方（オーナーの決定 2026-11-16。それより前のコミットは書き換えない）:

1行目は **「絵文字 + 種類 + 本文」**。scope を付けるときは `種類(scope)`。どの Step か、どの監査指摘かは本文の括弧か2行目以降に書く。

| 種類 | 絵文字 | | 種類 | 絵文字 |
|---|---|---|---|---|
| `feat` | ✨ | | `docs` | 📝 |
| `fix` | 🐛 | | `chore` | 🔧 |
| `refactor` | ♻️ | | `test` | ✅ |
| `style` | 🎨 | | `build` | 📦 |

```
✨ feat: スライドの追加・複製・削除（Step 4）
🐛 fix: SVG を編集モードに入れると抜けられない（Step 5 audit-1 #2）
♻️ refactor(features): 部品が store を import しない形にする
📝 docs: 機能の足し方を追記
```

末尾に、ハーネスが指定する `Co-Authored-By` の行を付ける。

**注意**: ループの監査役は `git diff HEAD` などで差分を読んでいる。監査中にコミットすると、ループの監査役が見ている差分が変わってしまう。
初回監査に出す前にステップの実装をコミットしておき、ループの監査役には `git diff <監査前のコミット>..HEAD` のようにコミットの範囲で渡す。
