import { search } from './plugin';

import { describe, expect, it } from 'vitest';
import { initModel, type Model } from '../../app/model';
import type { Msg } from '../../app/msg';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import { serializeDeck } from '../../model/serialize';
import { listPlugins, registerPlugin } from '../host';
import { searchStatus } from './update';

registerPlugin(search, 'builtin');

const BOX = 'left:0px; top:0px; width:100px; height:100px';

const DECK = `<body>
<section data-layout="blank">
  <div data-el style="${BOX}; color:red" title="cat">a cat &amp; <b class="cat">cat</b></div>
  <aside data-notes>cat in notes</aside>
</section>
<section data-layout="blank">
  <div data-el style="${BOX}">no match</div>
  <div data-el style="${BOX}">&lt;cat&gt;</div>
</section>
<section data-layout="blank">
  <svg data-el viewBox="0 0 10 10" style="${BOX}"><path d="M0 0 H10"></path><text>cat</text></svg>
</section>
</body>`;

const setup = () => initModel(parseDeck(DECK), 't.html');
const send = (model: Model, msg: Msg) => update(model, msg);
const next = (model: Model, query = 'cat') => send(model, { type: 'search/NextRequested', query });
const replace = (model: Model, replacement = 'dog', query = 'cat') =>
  send(model, { type: 'search/Replaced', query, replacement });
const replaceAll = (model: Model, replacement = 'dog', query = 'cat') =>
  send(model, { type: 'search/AllReplaced', query, replacement });
const el = (model: Model, slide: number, index: number) => model.deck.slides[slide].elements[index];
const where = (model: Model) => ({ current: model.current, selectedId: model.selectedId });

describe('登録', () => {
  it('プラグインのモジュールを先に読み込んでも、正しく登録できる', () => {
    expect(listPlugins().map((e) => e.plugin)).toEqual([search]);
  });
});

describe('search/NextRequested（次を探す）', () => {
  it('すべてのスライドの要素の文字とノートを順に巡り、そのスライドに移って要素を選ぶ。最後の次は最初に戻る', () => {
    const m0 = setup();
    const m1 = next(m0);
    expect(where(m1)).toEqual({ current: 0, selectedId: el(m0, 0, 0).id });
    expect(searchStatus(m1, 'cat')).toEqual({ total: 5, position: 1, replaced: null });
    const m2 = next(m1);
    expect(where(m2)).toEqual({ current: 0, selectedId: el(m0, 0, 0).id });
    expect(searchStatus(m2, 'cat').position).toBe(2);
    const m3 = next(m2);
    expect(where(m3)).toEqual({ current: 0, selectedId: null });
    expect(searchStatus(m3, 'cat').position).toBe(3);
    const m4 = next(m3);
    expect(where(m4)).toEqual({ current: 1, selectedId: el(m0, 1, 1).id });
    const m5 = next(m4);
    expect(where(m5)).toEqual({ current: 2, selectedId: el(m0, 2, 0).id });
    expect(searchStatus(m5, 'cat').position).toBe(5);
    const wrapped = next(m5);
    expect(where(wrapped)).toEqual({ current: 0, selectedId: el(m0, 0, 0).id });
    expect(searchStatus(wrapped, 'cat').position).toBe(1);
  });

  it('Deck と履歴は変えない', () => {
    const m0 = setup();
    const m = next(next(m0));
    expect(m.deck).toBe(m0.deck);
    expect(m.history).toBe(m0.history);
  });

  it('表示中のスライドの先頭から探し始める', () => {
    const m0 = send(setup(), { type: 'SlideSelected', index: 1 });
    expect(where(next(m0))).toEqual({ current: 1, selectedId: el(m0, 1, 1).id });
  });

  it('前と違う文字を探すときは、表示中のスライドの先頭から探し直す', () => {
    const m = next(next(next(setup())));
    expect(where(next(m, 'match'))).toEqual({ current: 1, selectedId: el(m, 1, 0).id });
  });

  it('大文字と小文字を区別する', () => {
    const m0 = setup();
    expect(searchStatus(m0, 'CAT').total).toBe(0);
    expect(next(m0, 'CAT')).toBe(m0);
  });

  it('タグ名・属性・style には当たらない', () => {
    const m0 = setup();
    expect(searchStatus(m0, 'red').total).toBe(0);
    expect(searchStatus(m0, 'title').total).toBe(0);
    expect(searchStatus(m0, 'path').total).toBe(0);
  });

  it('見つからなければ何も変えず、件数は 0 になる', () => {
    const m0 = setup();
    expect(next(m0, 'zebra')).toBe(m0);
    expect(searchStatus(m0, 'zebra')).toEqual({ total: 0, position: null, replaced: null });
  });

  it('まだ探していなければ、何件目かは出さない', () => {
    expect(searchStatus(setup(), 'cat')).toEqual({ total: 5, position: null, replaced: null });
  });

  it('空の文字では何もしない', () => {
    const m0 = setup();
    expect(next(m0, '')).toBe(m0);
    expect(searchStatus(m0, '')).toEqual({ total: 0, position: null, replaced: null });
  });

  it('テキスト編集中・ドラッグ中は何もしない', () => {
    const m0 = setup();
    const editing = send(m0, { type: 'EditRequested', id: el(m0, 0, 0).id });
    expect(editing.editingId).not.toBeNull();
    expect(next(editing)).toBe(editing);
  });
});

describe('search/Replaced（置換）', () => {
  it('まだ選んだ一致が無ければ、置き換えずに最初の一致を探す', () => {
    const m0 = setup();
    const m = replace(m0);
    expect(m.deck).toBe(m0.deck);
    expect(where(m)).toEqual({ current: 0, selectedId: el(m0, 0, 0).id });
  });

  it('選んでいる一致だけを置き換えて次の一致に移り、タグ・属性・style は変えない。1回の Undo で戻る', () => {
    const found = next(setup());
    const m = replace(found);
    const changed = el(m, 0, 0);
    expect(changed.html).toBe('a dog &amp; <b class="cat">cat</b>');
    expect(changed.attrs).toEqual({ title: 'cat' });
    expect(changed.style).toBe(el(found, 0, 0).style);
    expect(m.history.past).toHaveLength(found.history.past.length + 1);
    expect(where(m)).toEqual({ current: 0, selectedId: changed.id });
    expect(searchStatus(m, 'cat')).toEqual({ total: 4, position: 1, replaced: null });
    expect(send(m, { type: 'Undo' }).deck).toBe(found.deck);
  });

  it('置き換える文字に探す文字が入っていても、置き換えた文字の後から次を探す', () => {
    const m = replace(next(setup()), 'cats');
    expect(el(m, 0, 0).html).toBe('a cats &amp; <b class="cat">cat</b>');
    expect(searchStatus(m, 'cat')).toEqual({ total: 5, position: 2, replaced: null });
  });

  it('文字のまとまりが空になっても、その次の一致に移る', () => {
    const deck = parseDeck(`<body><section><div data-el style="${BOX}">cat<b>cat</b></div><div data-el style="${BOX}">cat</div></section></body>`);
    const m = replace(next(initModel(deck, 't.html')), '');
    expect(m.deck.slides[0].elements[0].html).toBe('<b>cat</b>');
    expect(where(m)).toEqual({ current: 0, selectedId: m.deck.slides[0].elements[0].id });
    expect(searchStatus(m, 'cat')).toEqual({ total: 2, position: 1, replaced: null });
  });

  it('ノートの一致も置き換えられる', () => {
    const atNotes = next(next(next(setup())));
    const m = replace(atNotes);
    expect(m.deck.slides[0].notes).toBe('dog in notes');
    expect(where(m)).toEqual({ current: 1, selectedId: el(m, 1, 1).id });
  });

  it('& < > を含む文字を置き換えても、タグにならずに文字として残る', () => {
    const m0 = setup();
    const found = next(m0, '<cat>');
    expect(where(found)).toEqual({ current: 1, selectedId: el(m0, 1, 1).id });
    const m = replace(found, '<b>&</b>', '<cat>');
    expect(el(m, 1, 1).html).toBe('&lt;b&gt;&amp;&lt;/b&gt;');
  });

  it('最後の一致を置き換えたら、その要素を選んだままにする', () => {
    const deck = parseDeck(`<body><section><div data-el style="${BOX}">cat</div></section></body>`);
    const m = replace(next(initModel(deck, 't.html')));
    expect(m.deck.slides[0].elements[0].html).toBe('dog');
    expect(m.selectedId).toBe(m.deck.slides[0].elements[0].id);
    expect(searchStatus(m, 'cat')).toEqual({ total: 0, position: null, replaced: null });
  });

  it('前に選んだ一致が別の文字のものなら、置き換えずに探す', () => {
    const found = next(setup(), 'match');
    const m = replace(found);
    expect(m.deck).toBe(found.deck);
    expect(where(m)).toEqual({ current: 1, selectedId: el(found, 1, 1).id });
  });

  it('テキスト編集中は何もしない', () => {
    const found = next(setup());
    const editing = send(found, { type: 'EditRequested', id: el(found, 0, 0).id });
    expect(replace(editing)).toBe(editing);
  });
});

describe('search/AllReplaced（すべて置換）', () => {
  it('すべてのスライドの要素の文字とノートを置き換え、タグ・属性・style は変えない。履歴は1件で、1回の Undo で戻る', () => {
    const m0 = setup();
    const m = replaceAll(m0);
    expect(el(m, 0, 0).html).toBe('a dog &amp; <b class="cat">dog</b>');
    expect(el(m, 0, 0).attrs).toEqual({ title: 'cat' });
    expect(el(m, 0, 0).style).toBe(el(m0, 0, 0).style);
    expect(m.deck.slides[0].notes).toBe('dog in notes');
    expect(el(m, 1, 0)).toBe(el(m0, 1, 0));
    expect(el(m, 1, 1).html).toBe('&lt;dog&gt;');
    expect(el(m, 2, 0).html).toBe('<path d="M0 0 H10"></path><text>dog</text>');
    expect(el(m, 2, 0).attrs).toEqual(el(m0, 2, 0).attrs);
    expect(m.history.past).toHaveLength(1);
    expect(searchStatus(m, 'cat')).toEqual({ total: 0, position: null, replaced: 5 });
    const undone = send(m, { type: 'Undo' });
    expect(undone.deck).toBe(m0.deck);
    expect(searchStatus(undone, 'cat')).toEqual({ total: 5, position: null, replaced: null });
  });

  it('選択と表示中のスライドはそのまま', () => {
    const m0 = send(setup(), { type: 'SlideSelected', index: 1 });
    const selected = send(m0, { type: 'ElementSelected', id: el(m0, 1, 0).id });
    const m = replaceAll(selected);
    expect(where(m)).toEqual(where(selected));
  });

  it('保存して開き直しても、置き換えた文字とタグ・属性がそのまま読める', () => {
    const m = replaceAll(setup());
    const reopened = parseDeck(serializeDeck(m.deck));
    expect(reopened.slides.map((s) => s.elements.map((e) => [e.tag, e.attrs, e.style, e.html]))).toEqual(
      m.deck.slides.map((s) => s.elements.map((e) => [e.tag, e.attrs, e.style, e.html])),
    );
    expect(reopened.slides.map((s) => s.notes)).toEqual(m.deck.slides.map((s) => s.notes));
  });

  it('一致が無ければ何も変えず、履歴も積まない', () => {
    const m0 = setup();
    expect(replaceAll(m0, 'dog', 'zebra')).toBe(m0);
  });

  it('ノートは前後の空白を除いて持つ（開き直したときと同じ形にする）', () => {
    const m = replaceAll(setup(), '', 'cat in');
    expect(m.deck.slides[0].notes).toBe('notes');
  });

  it('テキスト編集中は何もしない', () => {
    const m0 = setup();
    const editing = send(m0, { type: 'EditRequested', id: el(m0, 0, 0).id });
    expect(replaceAll(editing)).toBe(editing);
  });
});

describe('外から来る値（部品が送る Msg の文字）', () => {
  const notStrings: unknown[] = [undefined, null, 1, {}, ['cat'], { toString: () => 'cat' }];

  it('探す文字が文字列でない・空なら、どの Msg も何もしない', () => {
    const m0 = next(setup());
    for (const query of [...notStrings, '']) {
      for (const type of ['search/NextRequested', 'search/Replaced', 'search/AllReplaced']) {
        expect(send(m0, { type, query, replacement: 'dog' } as unknown as Msg)).toBe(m0);
      }
    }
  });

  it('置き換える文字が文字列でなければ、置換もすべて置換も何もしない', () => {
    const m0 = next(setup());
    for (const replacement of notStrings) {
      for (const type of ['search/Replaced', 'search/AllReplaced']) {
        expect(send(m0, { type, query: 'cat', replacement } as unknown as Msg)).toBe(m0);
      }
    }
  });

  it('知らない種類の Msg は何もしない', () => {
    const m0 = setup();
    expect(send(m0, { type: 'search/Unknown', query: 'cat' } as unknown as Msg)).toBe(m0);
  });
});
