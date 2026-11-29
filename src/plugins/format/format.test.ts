import { format } from './plugin';

import { describe, expect, it } from 'vitest';
import { initModel, type Model } from '../../app/model';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import { serializeDeck } from '../../model/serialize';
import sample from '../../samples/sample-deck.html?raw';
import { listPlugins, registerPlugin, setPluginEnabled } from '../host';
import { readDeclaration, withDeclaration } from './declarations';
import { currentFormat, formatTarget, type FormatMsg } from './update';

registerPlugin(format, 'builtin');

const SLIDE_WITH_CIRCLE_AND_IMAGE = 2;
const BODY_PLACEHOLDER = 1;
const CIRCLE = 2;
const IMAGE = 3;
const BLANK_SLIDE = 3;
const BIG_TEXT = 1;
const ARROW = 2;

function selecting(slideIndex: number, elementIndex: number): Model {
  const m = update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: slideIndex });
  return update(m, { type: 'ElementSelected', id: m.deck.slides[slideIndex].elements[elementIndex].id });
}

function styleOf(m: Model, slideIndex: number, elementIndex: number): string {
  return m.deck.slides[slideIndex].elements[elementIndex].style;
}

function send(m: Model, msg: FormatMsg): Model {
  return update(m, msg);
}

describe('登録', () => {
  it('プラグインのモジュールを先に読み込んでも、正しく登録できる', () => {
    expect(listPlugins().map((e) => e.plugin)).toEqual([format]);
  });

  it('style を書き換えるので API 1.6 を求める', () => {
    expect(format.apiVersion).toBe('1.6');
  });
});

describe('書式を付ける・外す（1回の操作が履歴の1件で、1回の Undo で戻る）', () => {
  const CIRCLE_STYLE_AS_PARSED = 'background: rgb(244, 162, 89); border-radius: 50%';

  it('読み込んだ style はブラウザが整えた形（色は rgb()、末尾に「;」）で、書き換えると末尾の「;」は落ちる（下のテストの前提）', () => {
    expect(styleOf(selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE), SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE)).toBe(`${CIRCLE_STYLE_AS_PARSED};`);
  });

  it.each([
    ['塗りを替えると、もとの background の場所で書き換え、ほかの宣言は残す', { type: 'format/ColorSet', target: 'fill', color: '#1c7ed6' }, 'background:#1c7ed6; border-radius: 50%'],
    ['塗りを外すと background を消す', { type: 'format/ColorSet', target: 'fill', color: null }, 'border-radius: 50%'],
    ['文字の色を付けると末尾に足す', { type: 'format/ColorSet', target: 'text', color: '#e03131' }, `${CIRCLE_STYLE_AS_PARSED}; color:#e03131`],
    ['文字の大きさを付ける', { type: 'format/FontSizeSet', px: 48 }, `${CIRCLE_STYLE_AS_PARSED}; font-size:48px`],
    ['太字にする', { type: 'format/Toggled', style: 'bold' }, `${CIRCLE_STYLE_AS_PARSED}; font-weight:bold`],
    ['斜体にする', { type: 'format/Toggled', style: 'italic' }, `${CIRCLE_STYLE_AS_PARSED}; font-style:italic`],
    ['中央に揃える', { type: 'format/AlignSet', align: 'center' }, `${CIRCLE_STYLE_AS_PARSED}; text-align:center`],
  ] as const)('%s', (_, msg, expected) => {
    const m0 = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE);
    const m = send(m0, msg);
    expect(styleOf(m, SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE)).toBe(expected);
    expect(m.history.past).toHaveLength(m0.history.past.length + 1);
    expect(m.selectedId).toBe(m0.selectedId);
    expect(update(m, { type: 'Undo' }).deck).toBe(m0.deck);
  });

  it('太字・斜体は、付いていれば normal を書いて外す（テーマで太字のタイトルも細くできるように）', () => {
    const m0 = selecting(BLANK_SLIDE, BIG_TEXT);
    expect(readDeclaration(styleOf(m0, BLANK_SLIDE, BIG_TEXT), 'font-weight')).toBe('700');
    const unbold = send(m0, { type: 'format/Toggled', style: 'bold' });
    expect(readDeclaration(styleOf(unbold, BLANK_SLIDE, BIG_TEXT), 'font-weight')).toBe('normal');
    const bold = send(unbold, { type: 'format/Toggled', style: 'bold' });
    expect(readDeclaration(styleOf(bold, BLANK_SLIDE, BIG_TEXT), 'font-weight')).toBe('bold');
    const italic = send(send(bold, { type: 'format/Toggled', style: 'italic' }), { type: 'format/Toggled', style: 'italic' });
    expect(readDeclaration(styleOf(italic, BLANK_SLIDE, BIG_TEXT), 'font-style')).toBe('normal');
  });

  it('文字の大きさを null にすると font-size を消す', () => {
    const m = send(selecting(BLANK_SLIDE, BIG_TEXT), { type: 'format/FontSizeSet', px: null });
    expect(readDeclaration(styleOf(m, BLANK_SLIDE, BIG_TEXT), 'font-size')).toBeNull();
  });

  it('px 以外（em など）で書かれた文字の大きさも、null で消せる（audit-1 #3）', () => {
    const m0 = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE);
    const el = m0.deck.slides[SLIDE_WITH_CIRCLE_AND_IMAGE].elements[CIRCLE];
    const withEm: Model = {
      ...m0,
      deck: {
        ...m0.deck,
        slides: m0.deck.slides.map((s, i) =>
          i === SLIDE_WITH_CIRCLE_AND_IMAGE
            ? { ...s, elements: s.elements.map((e) => (e.id === el.id ? { ...e, style: 'font-size:2em; color:#111111' } : e)) }
            : s,
        ),
      },
    };
    const m = send(withEm, { type: 'format/FontSizeSet', px: null });
    expect(styleOf(m, SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE)).toBe('color:#111111');
    expect(update(m, { type: 'Undo' }).deck).toBe(withEm.deck);
  });

  it('style が空のプレースホルダーにも書け、位置の上書き（rect）は変えない', () => {
    const m0 = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, BODY_PLACEHOLDER);
    const m = send(m0, { type: 'format/ColorSet', target: 'text', color: '#2f9e44' });
    expect(styleOf(m, SLIDE_WITH_CIRCLE_AND_IMAGE, BODY_PLACEHOLDER)).toBe('color:#2f9e44');
    expect(m.deck.slides[SLIDE_WITH_CIRCLE_AND_IMAGE].elements[BODY_PLACEHOLDER].rect).toEqual({ w: 1000 });
  });

  it('今と同じ値にするときは何もしない（履歴に積まない）', () => {
    const m0 = selecting(BLANK_SLIDE, BIG_TEXT);
    expect(send(m0, { type: 'format/AlignSet', align: 'center' })).toBe(m0);
    expect(send(m0, { type: 'format/FontSizeSet', px: 96 })).toBe(m0);
    const circle = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE);
    expect(send(circle, { type: 'format/ColorSet', target: 'text', color: null })).toBe(circle);
  });

  it('rgb() で書かれた色と同じ色を選んだときも、同じ値として何もしない', () => {
    const m0 = selecting(BLANK_SLIDE, BIG_TEXT);
    expect(send(m0, { type: 'format/ColorSet', target: 'text', color: '#FFFFFF' })).toBe(m0);
    const circle = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE);
    expect(send(circle, { type: 'format/ColorSet', target: 'fill', color: '#f4a259' })).toBe(circle);
  });

  it('保存して開き直しても書式が残る', () => {
    let m = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, BODY_PLACEHOLDER);
    m = send(m, { type: 'format/FontSizeSet', px: 32 });
    m = send(m, { type: 'format/Toggled', style: 'italic' });
    m = send(m, { type: 'format/AlignSet', align: 'right' });
    m = send(m, { type: 'format/ColorSet', target: 'fill', color: '#ffffff' });
    const reopened = parseDeck(serializeDeck(m.deck)).slides[SLIDE_WITH_CIRCLE_AND_IMAGE].elements[BODY_PLACEHOLDER];
    expect(currentFormat(reopened.style)).toEqual({
      fontSize: 32,
      fontSizeNotInPx: null,
      bold: false,
      italic: true,
      align: 'right',
      color: null,
      fill: '#ffffff',
    });
  });
});

describe('効かないとき', () => {
  const MSGS: FormatMsg[] = [
    { type: 'format/ColorSet', target: 'fill', color: '#1c7ed6' },
    { type: 'format/ColorSet', target: 'text', color: '#1c7ed6' },
    { type: 'format/FontSizeSet', px: 48 },
    { type: 'format/Toggled', style: 'bold' },
    { type: 'format/Toggled', style: 'italic' },
    { type: 'format/AlignSet', align: 'left' },
  ];

  it.each(MSGS)('選択していないときは何もしない: %o', (msg) => {
    const m0 = update(selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE), { type: 'ElementSelected', id: null });
    expect(send(m0, msg)).toBe(m0);
  });

  it.each(MSGS)('テキスト編集中は何もしない: %o', (msg) => {
    const m0 = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, BODY_PLACEHOLDER);
    const editing = update(m0, { type: 'EditRequested', id: m0.selectedId! });
    expect(editing.editingId).not.toBeNull();
    expect(send(editing, msg)).toBe(editing);
  });

  it.each(MSGS)('ドラッグ中は何もしない: %o', (msg) => {
    const m0 = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE);
    const measured = update(m0, { type: 'BoxesMeasured', boxes: [{ id: m0.selectedId!, x: 1240, y: 300, w: 520, h: 520 }] });
    const dragging = update(measured, { type: 'DragStarted', id: m0.selectedId!, handle: null, pointer: { x: 1300, y: 400 } });
    expect(dragging.gesture).not.toBeNull();
    expect(send(dragging, msg)).toBe(dragging);
  });

  it.each(MSGS)('画像（img）には書式が意味を持たないので何もしない: %o', (msg) => {
    const m0 = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, IMAGE);
    expect(send(m0, msg)).toBe(m0);
  });

  it.each(MSGS)('SVG の図形（矢印）は色が中の path で決まるので何もしない: %o', (msg) => {
    const m0 = selecting(BLANK_SLIDE, ARROW);
    expect(send(m0, msg)).toBe(m0);
  });

  it('選択中の id が表示中のスライドに無いときは何もしない', () => {
    const m0 = { ...selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE), selectedId: 'not-on-this-slide' };
    expect(send(m0, { type: 'format/Toggled', style: 'bold' })).toBe(m0);
  });

  it('プラグインを無効にすると効かず、有効に戻すとまた効く', () => {
    const m0 = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE);
    setPluginEnabled('format', false);
    expect(send(m0, { type: 'format/Toggled', style: 'bold' })).toBe(m0);
    setPluginEnabled('format', true);
    expect(send(m0, { type: 'format/Toggled', style: 'bold' })).not.toBe(m0);
  });
});

describe('部品の外から送られた値（形の違う値は何もしない。落ちない）', () => {
  it.each([
    ['色が #rrggbb の形でない（宣言を足す・括弧で別の値を入れる）', { type: 'format/ColorSet', target: 'text', color: 'red; font-size:1px' }],
    ['色が文字列でない', { type: 'format/ColorSet', target: 'fill', color: 0 }],
    ['塗りと文字のどちらでもない', { type: 'format/ColorSet', target: 'border', color: '#000000' }],
    ['大きさが整数でない', { type: 'format/FontSizeSet', px: 12.5 }],
    ['大きさが 0 以下', { type: 'format/FontSizeSet', px: 0 }],
    ['大きさが大きすぎる', { type: 'format/FontSizeSet', px: 100000 }],
    ['大きさが数でない', { type: 'format/FontSizeSet', px: '48' }],
    ['知らない揃え方', { type: 'format/AlignSet', align: 'justify' }],
    ['知らない切り替え', { type: 'format/Toggled', style: 'underline' }],
  ])('%s', (_, msg) => {
    const m0 = selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE);
    expect(update(m0, msg as unknown as FormatMsg)).toBe(m0);
  });

  it('プリセットに無い #rrggbb の色も受け付ける（部品はプリセットしか送らないが、形が正しければ害が無いため）', () => {
    const m = send(selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE), { type: 'format/ColorSet', target: 'text', color: '#123ABC' });
    expect(readDeclaration(styleOf(m, SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE), 'color')).toBe('#123abc');
  });
});

describe('formatTarget（部品の有効・無効）', () => {
  it('選択中の文字・図形の要素で、ドラッグ・編集中でないときだけ返す', () => {
    expect(formatTarget(selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, CIRCLE))?.attrs).toBeDefined();
    expect(formatTarget(selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, BODY_PLACEHOLDER))?.ph).toBe('body');
    expect(formatTarget(selecting(SLIDE_WITH_CIRCLE_AND_IMAGE, IMAGE))).toBeNull();
    expect(formatTarget(selecting(BLANK_SLIDE, ARROW))).toBeNull();
    expect(formatTarget(update(selecting(BLANK_SLIDE, BIG_TEXT), { type: 'ElementSelected', id: null }))).toBeNull();
    const m0 = selecting(BLANK_SLIDE, BIG_TEXT);
    expect(formatTarget(update(m0, { type: 'EditRequested', id: m0.selectedId! }))).toBeNull();
  });
});

describe('currentFormat（今の値を部品に出す。要素の style に書いた分だけ読む）', () => {
  it('書いてある値を読む。色はプリセットと比べられるよう、不透明なら6桁の #rrggbb にそろえる', () => {
    expect(currentFormat('color:#FFF; font-size:96px; font-weight:700; text-align:center; background: rgb(244, 162, 89)')).toEqual({
      fontSize: 96,
      fontSizeNotInPx: null,
      bold: true,
      italic: false,
      align: 'center',
      color: '#ffffff',
      fill: '#f4a259',
    });
  });

  it('半透明の色や名前の色は、書いてあるまま（小文字）で読む', () => {
    expect(currentFormat('color: rgba(0, 0, 0, 0.5)').color).toBe('rgba(0, 0, 0, 0.5)');
    expect(currentFormat('color: Red').color).toBe('red');
  });

  it('書いていなければ「指定なし」として読む（テーマやレイアウトから来る値までは読まない。要素の style にしか触れないため）', () => {
    expect(currentFormat('')).toEqual({ fontSize: null, fontSizeNotInPx: null, bold: false, italic: false, align: null, color: null, fill: null });
  });

  it('塗りは background-color も読み、グラデーションなど色1つでない background は「指定なし」とする', () => {
    expect(currentFormat('background-color:#ABCDEF').fill).toBe('#abcdef');
    expect(currentFormat('background:linear-gradient(135deg, #1e3a5f, #2a9d8f)').fill).toBeNull();
  });

  it('塗りは background と background-color のうち、後に書いた方を読む（描画と同じ。audit-1 #4）', () => {
    expect(currentFormat('background-color:#ff0000; background:#0000ff').fill).toBe('#0000ff');
    expect(currentFormat('background:#0000ff; background-color:#ff0000').fill).toBe('#ff0000');
    expect(currentFormat('background-color:#ff0000; background:linear-gradient(#000, #fff)').fill).toBeNull();
  });

  it('px でない大きさは px の値としては「指定なし」と読み、書いてあるまま別に読む（部品に出して「指定しない」で消せるように。audit-1 #3）', () => {
    expect(currentFormat('font-size:2em').fontSize).toBeNull();
    expect(currentFormat('font-size:2em').fontSizeNotInPx).toBe('2em');
  });

  it('太字は bold・bolder・600 以上を太字と読み、斜体は italic・oblique を斜体と読む', () => {
    expect(currentFormat('font-weight:bolder').bold).toBe(true);
    expect(currentFormat('font-weight:600').bold).toBe(true);
    expect(currentFormat('font-weight:500').bold).toBe(false);
    expect(currentFormat('font-style:oblique').italic).toBe(true);
  });
});

describe('declarations（style の文字列の読み書き）', () => {
  it('括弧や引用符の中の「;」で宣言を分けない', () => {
    const style = 'background:url("a;b.png"); font-family:"x;y"';
    expect(readDeclaration(style, 'background')).toBe('url("a;b.png")');
    expect(withDeclaration(style, 'color', '#000000')).toBe('background:url("a;b.png"); font-family:"x;y"; color:#000000');
  });

  it('プロパティ名は大文字小文字を区別せず、同じプロパティが2つあれば後のほうを読み、書くときは1つにまとめる', () => {
    const style = 'COLOR:#111111; color:#222222; top:3px';
    expect(readDeclaration(style, 'color')).toBe('#222222');
    expect(withDeclaration(style, 'color', '#333333')).toBe('color:#333333; top:3px');
    expect(withDeclaration(style, 'color', null)).toBe('top:3px');
  });

  it('空の宣言と末尾の「;」は落とす', () => {
    expect(withDeclaration('color:#111111;; ', 'font-size', '10px')).toBe('color:#111111; font-size:10px');
  });

  it('消す宣言が無ければ元の文字列をそのまま返す', () => {
    expect(withDeclaration('color:#111111;', 'font-size', null)).toBe('color:#111111;');
  });
});
