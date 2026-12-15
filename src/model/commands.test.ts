import { describe, expect, it } from 'vitest';
import sample from '../samples/sample-deck.html?raw';
import {
  ADD_SLIDE_AT_TOP,
  addSlide,
  deleteElement,
  deleteSlide,
  duplicateSlide,
  insertElement,
  isEmptyHtml,
  moveElement,
  moveSlide,
  setNotes,
  updateElement,
} from './commands';
import { parseDeck } from './parse';
import { renderSlideHtml, resolveRect } from './render';
import { serializeDeck } from './serialize';

const deck = parseDeck(sample);
const slide = deck.slides[1];
const title = slide.elements[0];

describe('updateElement', () => {
  it('プレースホルダーを動かすと、動かした分だけが上書きとして記録される', () => {
    const next = updateElement(deck, slide.id, title.id, { rect: { x: 300.4, y: 99.6 } });
    const moved = next.slides[1].elements[0];
    expect(moved.rect).toEqual({ x: 300, y: 100 });
    expect(resolveRect(next, next.slides[1], moved)).toEqual({ x: 300, y: 100, w: 1680, h: 140 });
    expect(serializeDeck(next)).toContain('<div data-ph="title" style="left:300px; top:100px">');
  });

  it('元の Deck は書き換えず、変更していないスライドは同じオブジェクトのまま', () => {
    const next = updateElement(deck, slide.id, title.id, { html: '新しいタイトル' });
    expect(deck.slides[1].elements[0].html).toBe('このファイルの仕組み');
    expect(next.slides[1].elements[0].html).toBe('新しいタイトル');
    expect(next.slides[0]).toBe(deck.slides[0]);
    expect(next.slides[1]).not.toBe(deck.slides[1]);
  });
});

describe('updateElement（異常な入力）', () => {
  it('NaN や Infinity は捨て、ファイルに書き出さない', () => {
    const next = updateElement(deck, slide.id, title.id, { rect: { x: NaN, w: Infinity, y: 50 } });
    expect(next.slides[1].elements[0].rect).toEqual({ y: 50 });
    expect(serializeDeck(next)).not.toContain('NaN');
  });

  it('存在しない id なら元の Deck をそのまま返す', () => {
    expect(updateElement(deck, slide.id, 'no-such-id', { html: 'x' })).toBe(deck);
  });

  it('丸めた結果が同じなら元の Deck をそのまま返す（空の履歴を積まないため）', () => {
    const moved = updateElement(deck, slide.id, title.id, { rect: { x: 300 } });
    expect(updateElement(moved, slide.id, title.id, { rect: { x: 300.3 } })).toBe(moved);
    expect(updateElement(deck, slide.id, title.id, { html: title.html })).toBe(deck);
  });
});

describe('updateElement の style', () => {
  const circleSlide = deck.slides[2];
  const circle = circleSlide.elements[2];

  it('style を変えると、保存して読み直しても残り、描画にも出る', () => {
    const next = updateElement(deck, circleSlide.id, circle.id, { style: 'background:#264653; opacity:0.5' });
    const changed = next.slides[2].elements[2];
    expect(changed.style).toBe('background:#264653; opacity:0.5');
    expect(changed.rect).toBe(circle.rect);
    expect(parseDeck(serializeDeck(next)).slides[2].elements[2].style).toContain('background: rgb(38, 70, 83)');
    expect(renderSlideHtml(next, next.slides[2])).toContain('left:1240px; top:300px; width:520px; height:520px; background:#264653; opacity:0.5');
  });

  it('空の文字列なら位置以外のスタイルを消す', () => {
    const next = updateElement(deck, circleSlide.id, circle.id, { style: '' });
    expect(next.slides[2].elements[2].style).toBe('');
    expect(serializeDeck(next)).toContain('<div data-el style="left:1240px; top:300px; width:520px; height:520px"></div>');
  });

  it('同じ style なら元の Deck をそのまま返す（空の履歴を積まないため）', () => {
    expect(updateElement(deck, circleSlide.id, circle.id, { style: circle.style })).toBe(deck);
    expect(updateElement(deck, circleSlide.id, circle.id, { rect: { ...circle.rect }, html: circle.html, style: circle.style })).toBe(deck);
  });

  it('style を渡さなければ今の style のまま', () => {
    const next = updateElement(deck, circleSlide.id, circle.id, { html: 'x' });
    expect(next.slides[2].elements[2].style).toBe(circle.style);
  });

  it.each([42, null, { color: 'red' }, ['color:red']])('文字列でない style（%j）は無視する（外部プラグインから来ても保存が壊れないように）', (style) => {
    expect(updateElement(deck, circleSlide.id, circle.id, { style } as never)).toBe(deck);
    const moved = updateElement(deck, circleSlide.id, circle.id, { rect: { x: 10 }, style } as never);
    expect(moved.slides[2].elements[2].style).toBe(circle.style);
    expect(serializeDeck(moved)).not.toMatch(/\[object Object\]|style="42"|null/);
  });

  it('style に書いた left・top・width・height の宣言は捨てる（rect より後ろに書かれて描画で rect に勝ち、移動やリサイズが効かなくなるため）', () => {
    const next = updateElement(deck, circleSlide.id, circle.id, {
      style: 'LEFT: 5px; color:red; top:1%;width : 10px; height:auto; min-width:3px',
    });
    const changed = next.slides[2].elements[2];
    expect(changed.style).toBe('color:red; min-width:3px');
    expect(renderSlideHtml(next, next.slides[2])).toContain('left:1240px; top:300px; width:520px; height:520px; color:red; min-width:3px');
    expect(parseDeck(serializeDeck(next)).slides[2].elements[2].rect).toEqual(circle.rect);
  });

  it('位置の宣言を捨てた結果が今の style と同じなら元の Deck をそのまま返す', () => {
    expect(updateElement(deck, circleSlide.id, circle.id, { style: `${circle.style}; left:0px` })).toBe(deck);
  });

  it('位置の宣言を探すとき、括弧と引用符の中のセミコロンでは区切らない（data URI の背景などを壊さないため）', () => {
    const style = `background:url("data:image/png;base64,AAAA;left:0") center; font-family:'a;left:1px', serif; content:"\\";top:0"`;
    const next = updateElement(deck, circleSlide.id, circle.id, { style: `${style}; top:9px` });
    expect(next.slides[2].elements[2].style).toBe(style);
  });

  it('位置の宣言が無ければ、渡した文字列をそのまま入れる（空白や末尾のセミコロンを整えない）', () => {
    const next = updateElement(deck, circleSlide.id, circle.id, { style: '  color : red ;' });
    expect(next.slides[2].elements[2].style).toBe('  color : red ;');
  });

  it('CSS として正しいかは確かめない（保存では属性の値として escape され、描画ではブラウザが読めない宣言を無視するため）', () => {
    const next = updateElement(deck, circleSlide.id, circle.id, { style: 'not css at all "quoted" & <b>' });
    expect(next.slides[2].elements[2].style).toBe('not css at all "quoted" & <b>');
    const saved = serializeDeck(next);
    expect(saved).toContain('style="left:1240px; top:300px; width:520px; height:520px; not css at all &quot;quoted&quot; &amp; <b>"');
    expect(parseDeck(saved).slides[2].elements).toHaveLength(circleSlide.elements.length);
  });

  it('inset・right・bottom・position など left・top・width・height 以外の宣言は確かめず残す（ファイルでも位置以外のスタイルは自由で、parse もこの4つだけを rect に分けるため）', () => {
    const next = updateElement(deck, circleSlide.id, circle.id, { style: 'inset:0; right:0; bottom:0; position:static' });
    expect(next.slides[2].elements[2].style).toBe('inset:0; right:0; bottom:0; position:static');
  });

  it('プレースホルダーの style も変えられ、レイアウトの style より後ろに書かれて勝つ', () => {
    const next = updateElement(deck, slide.id, title.id, { style: 'border-bottom:none' });
    expect(renderSlideHtml(next, next.slides[1])).toMatch(/border-bottom: 4px solid rgb\(30, 58, 95\);+ border-bottom:none; --el-w:1680px !important; --el-h:140px !important"/);
    expect(serializeDeck(next)).toContain('<div data-ph="title" style="border-bottom:none">');
  });
});

describe('moveElement（重なり順。elements の後ろほど手前に描かれる）', () => {
  const s = deck.slides[2];
  const ids0 = s.elements.map((e) => e.id);
  const order = (d: typeof deck) => d.slides[2].elements.map((e) => e.id);

  it('取り除いた後の位置に入れる（moveSlide と同じ数え方）', () => {
    expect(order(moveElement(deck, s.id, ids0[0], 3))).toEqual([ids0[1], ids0[2], ids0[3], ids0[0]]);
    expect(order(moveElement(deck, s.id, ids0[3], 0))).toEqual([ids0[3], ids0[0], ids0[1], ids0[2]]);
    expect(order(moveElement(deck, s.id, ids0[1], 2))).toEqual([ids0[0], ids0[2], ids0[1], ids0[3]]);
  });

  it('元の Deck は書き換えず、ほかのスライドと要素は同じオブジェクトのまま', () => {
    const next = moveElement(deck, s.id, ids0[0], 3);
    expect(order(deck)).toEqual(ids0);
    expect(next.slides[1]).toBe(deck.slides[1]);
    expect(next.slides[2].elements[3]).toBe(s.elements[0]);
  });

  it('描画と保存は elements の順に要素を書き、読み直しても順番が残る', () => {
    const next = moveElement(deck, s.id, ids0[3], 0);
    const html = renderSlideHtml(next, next.slides[2]);
    expect(html.indexOf('<img')).toBeLessThan(html.indexOf('data-ph="title"'));
    const reloaded = parseDeck(serializeDeck(next)).slides[2].elements;
    expect(reloaded.map((e) => e.tag)).toEqual(['img', 'div', 'div', 'div']);
    expect(reloaded.map((e) => e.ph)).toEqual([undefined, 'title', 'body', undefined]);
  });

  it('同じ位置・範囲外の位置・無い要素・無いスライドなら元の Deck をそのまま返す（moveSlide と同じく端に丸めない）', () => {
    expect(moveElement(deck, s.id, ids0[1], 1)).toBe(deck);
    expect(moveElement(deck, s.id, ids0[1], -1)).toBe(deck);
    expect(moveElement(deck, s.id, ids0[1], 4)).toBe(deck);
    expect(moveElement(deck, s.id, 'no-such-id', 0)).toBe(deck);
    expect(moveElement(deck, 'no-such-slide', ids0[1], 0)).toBe(deck);
  });

  it.each([NaN, 1.5, Infinity, '0', null])('位置が整数でない（%o）なら元の Deck をそのまま返す（外部プラグインから来ても先頭などへ動かないように）', (toIndex) => {
    expect(moveElement(deck, s.id, ids0[3], toIndex as never)).toBe(deck);
  });
});

describe('deleteElement', () => {
  it('存在しない id なら元の Deck をそのまま返す', () => {
    expect(deleteElement(deck, slide.id, 'no-such-id')).toBe(deck);
  });

  it('要素を取り除く', () => {
    const next = deleteElement(deck, slide.id, title.id);
    expect(next.slides[1].elements.map((e) => e.ph)).toEqual(['body']);
  });
});

describe('スライドの操作', () => {
  const ids = () => {
    let n = 0;
    return () => `t${++n}`;
  };

  it('addSlide: レイアウトのプレースホルダーを空の要素として持つスライドを、指定位置の後ろに入れる', () => {
    const next = addSlide(deck, 0, 'title-body', ids());
    expect(next.slides).toHaveLength(deck.slides.length + 1);
    const added = next.slides[1];
    expect(added.id).toBe('t1');
    expect(added.layout).toBe('title-body');
    expect(added.elements.map((e) => [e.id, e.ph, e.html])).toEqual([
      ['t2', 'title', ''],
      ['t3', 'body', ''],
    ]);
    expect(serializeDeck(next)).toContain('<div data-ph="title"></div>');
    expect(parseDeck(serializeDeck(next)).slides[1].elements).toHaveLength(2);
  });

  it('addSlide: index = -1 なら先頭に入れる', () => {
    expect(addSlide(deck, ADD_SLIDE_AT_TOP, 'blank', ids()).slides[0].layout).toBe('blank');
  });

  it('duplicateSlide: 中身は同じで、id はすべて新しい', () => {
    const next = duplicateSlide(deck, 2, ids());
    const [a, b] = [next.slides[2], next.slides[3]];
    expect(b.elements.map((e) => e.html)).toEqual(a.elements.map((e) => e.html));
    expect(b.id).not.toBe(a.id);
    expect(b.elements.map((e) => e.id)).toEqual(['t2', 't3', 't4', 't5']);
    expect(b.elements[1].rect).not.toBe(a.elements[1].rect);
  });

  it('deleteSlide / moveSlide', () => {
    expect(deleteSlide(deck, 0).slides.map((s) => s.id)).toEqual(deck.slides.slice(1).map((s) => s.id));
    const ids0 = deck.slides.map((s) => s.id);
    expect(moveSlide(deck, 0, 2).slides.map((s) => s.id)).toEqual([ids0[1], ids0[2], ids0[0], ids0[3]]);
    expect(moveSlide(deck, 3, 0).slides.map((s) => s.id)).toEqual([ids0[3], ids0[0], ids0[1], ids0[2]]);
  });

  it('範囲外の指定では元の Deck をそのまま返す', () => {
    expect(deleteSlide(deck, 9)).toBe(deck);
    expect(duplicateSlide(deck, 9, ids())).toBe(deck);
    expect(moveSlide(deck, 1, 1)).toBe(deck);
    expect(moveSlide(deck, 0, 9)).toBe(deck);
  });

  it('isEmptyHtml', () => {
    expect(isEmptyHtml('')).toBe(true);
    expect(isEmptyHtml(' <br> ')).toBe(true);
    expect(isEmptyHtml('&nbsp;')).toBe(true);
    expect(isEmptyHtml('a')).toBe(false);
  });
});

describe('insertElement / setNotes', () => {
  it('insertElement は最前面（末尾）に追加する', () => {
    const el = { id: 'x', tag: 'div', rect: { x: 0, y: 0, w: 10, h: 10 }, style: '', attrs: {}, html: '' };
    const next = insertElement(deck, slide.id, el);
    const elements = next.slides[1].elements;
    expect(elements[elements.length - 1]).toBe(el);
  });

  it('setNotes は同じ内容なら元の Deck を返す', () => {
    expect(setNotes(deck, slide.id, slide.notes)).toBe(deck);
    expect(setNotes(deck, slide.id, 'x').slides[1].notes).toBe('x');
  });
});
