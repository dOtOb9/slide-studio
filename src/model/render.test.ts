import { describe, expect, it } from 'vitest';
import sample from '../samples/sample-deck.html?raw';
import { updateElement } from './commands';
import { parseDeck } from './parse';
import { renderSlideHtml } from './render';
import { serializeDeck } from './serialize';
import type { Deck, SlideElement } from './types';

const TRIANGLE_STYLE = 'background:#4c6ef5; clip-path:polygon(50% 0%, 100% 100%, 0% 100%)';

function element(id: string, fields: Partial<SlideElement>): SlideElement {
  return { id, tag: 'div', rect: {}, style: '', attrs: {}, html: '', ...fields };
}

function deckWith(elements: SlideElement[], placeholderStyle = 'font-size:40px'): Deck {
  return {
    width: 1920,
    height: 1080,
    css: '',
    layouts: [{ name: 'tb', placeholders: [{ name: 'body', rect: { x: 120, y: 260, w: 1680, h: 740 }, style: placeholderStyle }] }],
    slides: [{ id: 's1', layout: 'tb', notes: '', elements }],
  };
}

function renderedElement(deck: Deck, id: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderSlideHtml(deck, deck.slides[0]);
  return host.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
}

const renderedStyle = (deck: Deck, id: string) => renderedElement(deck, id).getAttribute('style');

describe('要素の大きさの CSS の変数（--el-w / --el-h）', () => {
  it('ファイルに書かれた幅と高さを、今までの style の後ろに --el-w / --el-h として足す', () => {
    const deck = deckWith([element('tri', { rect: { x: 10, y: 20, w: 360, h: 300 }, style: TRIANGLE_STYLE, attrs: { 'data-shape': 'triangle' } })]);
    expect(renderedStyle(deck, 'tri')).toBe(`left:10px; top:20px; width:360px; height:300px; ${TRIANGLE_STYLE}; --el-w:360px !important; --el-h:300px !important`);
  });

  it('描いた要素の style から、変数が要素の大きさ（px）として読める', () => {
    const deck = deckWith([element('tri', { rect: { x: 10, y: 20, w: 360, h: 300 }, style: TRIANGLE_STYLE })]);
    const style = renderedElement(deck, 'tri').style;
    expect(style.getPropertyValue('--el-w').trim()).toBe('360px');
    expect(style.getPropertyValue('--el-h').trim()).toBe('300px');
  });

  it('プレースホルダーは、レイアウトから受け継いだ大きさとスライドでの上書きを合わせた大きさにする', () => {
    const deck = deckWith([element('body', { ph: 'body', rect: { w: 1000 }, html: '本文' })]);
    expect(renderedStyle(deck, 'body')).toBe('left:120px; top:260px; width:1000px; height:740px; font-size:40px; --el-w:1000px !important; --el-h:740px !important');
  });

  it('プレースホルダーにスライドで px でない幅（width:auto）を書いても、変数はレイアウトから受け継いだ大きさのまま（実際の幅とずれる。docs/plugins.md に書いた振る舞い）', () => {
    const deck = deckWith([element('body', { ph: 'body', rect: {}, style: 'width:auto' })]);
    expect(renderedStyle(deck, 'body')).toBe('left:120px; top:260px; width:1680px; height:740px; font-size:40px; width:auto; --el-w:1680px !important; --el-h:740px !important');
  });

  it('大きさがファイルに無い要素には変数を書かない（描くときに測らない。サムネイルと書き出しは測れないため、画面と見た目がずれないように）', () => {
    const deck = deckWith([element('free', { rect: { x: 0, y: 0 }, style: 'width:50%; height:auto' })]);
    expect(renderedStyle(deck, 'free')).toBe('left:0px; top:0px; width:50%; height:auto');
  });

  it('幅か高さの片方だけがファイルにあれば、ある方の変数だけを書く', () => {
    const deck = deckWith([element('wide', { rect: { x: 0, y: 0, w: 400 } }), element('tall', { rect: { h: 90 } })]);
    expect(renderedStyle(deck, 'wide')).toBe('left:0px; top:0px; width:400px; --el-w:400px !important');
    expect(renderedStyle(deck, 'tall')).toBe('height:90px; --el-h:90px !important');
  });

  it('リサイズで rect が変わると、次に描いた変数も新しい大きさになる', () => {
    const deck = deckWith([element('tri', { rect: { x: 10, y: 20, w: 360, h: 300 }, style: TRIANGLE_STYLE })]);
    const resized = updateElement(deck, 's1', 'tri', { rect: { w: 720, h: 600 } });
    expect(renderedStyle(resized, 'tri')).toMatch(/; --el-w:720px !important; --el-h:600px !important$/);
  });

  it('見本の deck のすべての要素で、変数の値が描いた width / height と同じ', () => {
    const deck = parseDeck(sample);
    for (const slide of deck.slides) {
      const host = document.createElement('div');
      host.innerHTML = renderSlideHtml(deck, slide);
      for (const el of Array.from(host.querySelectorAll<HTMLElement>('section > *'))) {
        expect(el.style.getPropertyValue('--el-w').trim()).toBe(el.style.width);
        expect(el.style.getPropertyValue('--el-h').trim()).toBe(el.style.height);
      }
    }
  });
});

describe('要素の大きさの変数は保存しない（描くときだけ足す）', () => {
  it('serializeDeck は --el-w / --el-h を書かない', () => {
    const deck = deckWith([element('tri', { rect: { x: 10, y: 20, w: 360, h: 300 }, style: TRIANGLE_STYLE }), element('body', { ph: 'body', rect: {} })]);
    expect(serializeDeck(deck)).not.toMatch(/--el-[wh]/);
    expect(serializeDeck(parseDeck(sample))).not.toMatch(/--el-[wh]/);
  });
});

describe('ファイルに書かれた --el-w / --el-h（外から来る値）', () => {
  const written = `--el-w:10px; ${TRIANGLE_STYLE}; --el-h: 5px !important`;

  it('描くときは捨てて、土台が要素の大きさで書いた値だけにする（!important でも）', () => {
    const deck = deckWith([element('tri', { rect: { x: 10, y: 20, w: 360, h: 300 }, style: written })]);
    expect(renderedStyle(deck, 'tri')).toBe(`left:10px; top:20px; width:360px; height:300px; ${TRIANGLE_STYLE}; --el-w:360px !important; --el-h:300px !important`);
  });

  it('大きさがファイルに無い要素でも捨てる（変数は「要素の大きさ」か「無い」のどちらか）', () => {
    const deck = deckWith([element('free', { rect: { x: 0, y: 0 }, style: '--el-w:10px; color:red' })]);
    expect(renderedStyle(deck, 'free')).toBe('left:0px; top:0px; color:red');
  });

  it('大きさのある要素では、土台の変数を !important 付きで一番後ろに書くので、前にコメントやエスケープを付けて書いた !important にも勝つ（!important 同士は後ろが勝つ。jsdom は先の !important を残すので、computed の値は Edge で確かめた）', () => {
    const written = '/**/--el-w:10px !important; --el\\-h:20px !important; color:red';
    const deck = deckWith([element('tri', { rect: { x: 0, y: 0, w: 360, h: 300 }, style: written })]);
    expect(renderedStyle(deck, 'tri')).toBe(`left:0px; top:0px; width:360px; height:300px; ${written}; --el-w:360px !important; --el-h:300px !important`);
  });

  it('名前を文字のまま比べるので、コメントやエスケープを付けて書いたものまでは捨てない（大きさの無い要素では、その値が残る。人や AI がわざわざ書いたものなので、落ちずに見た目が変わるだけ）', () => {
    const deck = deckWith([element('free', { rect: { x: 0, y: 0 }, style: '/**/--el-w:10px; --el\\-h:20px; color:red' })]);
    expect(renderedStyle(deck, 'free')).toBe('left:0px; top:0px; /**/--el-w:10px; --el\\-h:20px; color:red');
  });

  const SIZED = 'left:0px; top:0px; width:360px; height:300px';
  const BASE_VARIABLES = '--el-w:360px !important; --el-h:300px !important';
  const sizedWith = (style: string) => renderedStyle(deckWith([element('tri', { rect: { x: 0, y: 0, w: 360, h: 300 }, style })]), 'tri');

  it.each([
    ['閉じていないコメント', '--el\\-w:10px !important; color:red; /*', `${SIZED}; --el\\-w:10px !important; color:red; /**/; ${BASE_VARIABLES}`],
    ['閉じていない括弧（引用符の無い url）', 'color:red; background:url(a', `${SIZED}; color:red; background:url(a); ${BASE_VARIABLES}`],
    ['閉じていない引用符', 'color:red; --x:"a', `${SIZED}; color:red; --x:"a"; ${BASE_VARIABLES}`],
    ['末尾の \\', 'color:red\\', `${SIZED}; color:red\\\n; ${BASE_VARIABLES}`],
    ['引用符の中の末尾の \\（入力の終わりでは無視される）', 'color:red; --x:"a\\', `${SIZED}; color:red; --x:"a"; ${BASE_VARIABLES}`],
    ['括弧と引用符が重なって閉じていない', 'color:red; --x:f([{"a', `${SIZED}; color:red; --x:f([{"a"}]); ${BASE_VARIABLES}`],
    ['引用符の無い url の中の /* はコメントでない', 'background:url(a/*b', `${SIZED}; background:url(a/*b); ${BASE_VARIABLES}`],
    ['@url( は at-keyword とただの括弧で、中の引用符は文字列', '--el\\-w:1px !important; --x:@url(a"b', `${SIZED}; --el\\-w:1px !important; --x:@url(a"b"); ${BASE_VARIABLES}`],
    ['#url( は hash とただの括弧で、中の引用符は文字列', '--el\\-w:1px !important; --x:#url(a"b', `${SIZED}; --el\\-w:1px !important; --x:#url(a"b"); ${BASE_VARIABLES}`],
    ['エスケープの直後の URL( は名前の続き（;URL という関数）で、中の引用符は文字列', '--el\\-w:1px !important; --x:\\;URL(a"b', `${SIZED}; --el\\-w:1px !important; --x:\\;URL(a"b"); ${BASE_VARIABLES}`],
    ['-url( は -url という関数で url でない', '--x:-url(a"b', `${SIZED}; --x:-url(a"b"); ${BASE_VARIABLES}`],
    ['1url( は単位が url の数で url でない', '--x:1url(a"b', `${SIZED}; --x:1url(a"b"); ${BASE_VARIABLES}`],
    ['エスケープで書いた \\75rl( は url で、中の引用符は文字列でない', '--el\\-w:1px !important; --x:\\75rl(a"b', `${SIZED}; --el\\-w:1px !important; --x:\\75rl(a"b); ${BASE_VARIABLES}`],
    ['空白で終わる 16 進のエスケープ \\75 rl( も url', '--x:\\75 rl(a"b', `${SIZED}; --x:\\75 rl(a"b); ${BASE_VARIABLES}`],
    ['<!-- の直後の URL( は url（<!-- は名前でなく1つの印）', '--el\\-w:1px !important; --x:<!--URL(a"b', `${SIZED}; --el\\-w:1px !important; --x:<!--URL(a"b); ${BASE_VARIABLES}`],
    ['引用符の中の 16 進のエスケープの後ろの空白（改行の \\f）はエスケープの一部で、引用符は終わらない', '--el\\-w:1px !important; --x:"\\a1\fb', `${SIZED}; --el\\-w:1px !important; --x:"\\a1\fb"; ${BASE_VARIABLES}`],
    ['引用符の中の \\ と改行は行の続きで、引用符は終わらない', '--el\\-w:1px !important; --x:"a\\\nb', `${SIZED}; --el\\-w:1px !important; --x:"a\\\nb"; ${BASE_VARIABLES}`],
    ['% の直後の url( は url', '--x:5%url(a"b', `${SIZED}; --x:5%url(a"b); ${BASE_VARIABLES}`],
  ])('style の末尾が途中で切れていても（%s）、入力の終わりで CSS が閉じるのと同じに閉じてから土台の変数を足す', (_case, written, expected) => {
    expect(sizedWith(written)).toBe(expected);
  });

  it('閉じている style は、閉じる文字を足さずに今までどおり描く', () => {
    const written = 'background:url("a;b") ; content:"x\\"y"; --x:f([{a}]) /* ; --el-w:1px */';
    expect(sizedWith(written)).toBe(`${SIZED}; ${written}; ${BASE_VARIABLES}`);
  });

  it('コメントの中の ; と --el-w で宣言を切り違えない（コメントを壊さない）', () => {
    expect(sizedWith('color:red /* ; --el-w:1px */')).toBe(`${SIZED}; color:red /* ; --el-w:1px */; ${BASE_VARIABLES}`);
  });

  it('大きさの無い要素では閉じる文字も足さない（後ろに何も足さないので、今までどおり入力の終わりで閉じる）', () => {
    const deck = deckWith([element('free', { rect: { x: 0, y: 0 }, style: 'color:red; /*' })]);
    expect(renderedStyle(deck, 'free')).toBe('left:0px; top:0px; color:red; /*');
  });

  it('レイアウトのプレースホルダーに書かれたものも捨てる', () => {
    const deck = deckWith([element('body', { ph: 'body', rect: {} })], '--el-h:1px; font-size:40px');
    expect(renderedStyle(deck, 'body')).toBe('left:120px; top:260px; width:1680px; height:740px; font-size:40px; --el-w:1680px !important; --el-h:740px !important');
  });

  it('値の中の引用符や括弧の中の ; で宣言を切り違えない', () => {
    const deck = deckWith([element('tri', { rect: { w: 360 }, style: `--el-w:url("a;b"); --el-h:calc(1px; 2px); color:red` })]);
    expect(renderedStyle(deck, 'tri')).toBe('width:360px; color:red; --el-w:360px !important');
  });

  it('名前が違う変数（大文字の --EL-W、--el-width など）は別の変数なので残す', () => {
    const deck = deckWith([element('tri', { rect: { w: 360 }, style: '--EL-W:1px; --el-width:2px' })]);
    expect(renderedStyle(deck, 'tri')).toBe('width:360px; --EL-W:1px; --el-width:2px; --el-w:360px !important');
  });

  it('Deck とファイルには書かれたまま残す（読み込み→書き出し→読み込み で変わらない）', () => {
    const html = `<body><section data-layout="blank"><div data-el style="left:10px; top:20px; width:360px; height:300px; --el-w:10px; color:red"></div></section></body>`;
    const deck = parseDeck(html);
    expect(deck.slides[0].elements[0].style).toContain('--el-w');
    const once = serializeDeck(deck);
    expect(once).toContain('--el-w');
    expect(serializeDeck(parseDeck(once))).toBe(once);
  });
});
