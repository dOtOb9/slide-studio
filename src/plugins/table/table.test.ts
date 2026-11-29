import { table } from './plugin';

import { describe, expect, it } from 'vitest';
import { initModel, type Model } from '../../app/model';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import { renderSlideHtml } from '../../model/render';
import { serializeDeck } from '../../model/serialize';
import sample from '../../samples/sample-deck.html?raw';
import { listPlugins, registerPlugin } from '../host';
import { MAX_COLS, MAX_ROWS } from './update';

registerPlugin(table, 'builtin');

const setup = () => update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: 1 });

const insert = (model: Model, rows: number, cols: number) => update(model, { type: 'table/Inserted', rows, cols });

const lastElement = (model: Model) => {
  const els = model.deck.slides[model.current].elements;
  return els[els.length - 1];
};

const cellsOf = (html: string) => {
  const t = document.createElement('table');
  t.innerHTML = html;
  return Array.from(t.querySelectorAll(':scope > tbody > tr')).map((tr) =>
    Array.from(tr.children).map((cell) => cell.tagName.toLowerCase()).join(' '),
  );
};

describe('登録', () => {
  it('プラグインのモジュールを先に読み込んでも、正しく登録できる', () => {
    expect(listPlugins().map((e) => e.plugin)).toEqual([table]);
  });
});

describe('table/Inserted', () => {
  it('表示中のスライドの中央に table の要素を1つ挿入し、選択する。1回の Undo で消える', () => {
    const m0 = setup();
    const m = insert(m0, 3, 4);
    const added = lastElement(m);
    expect(m.deck.slides[1].elements).toHaveLength(m0.deck.slides[1].elements.length + 1);
    expect(added).toMatchObject({ id: 'n1', tag: 'table', attrs: { 'data-table': '' } });
    expect(added.ph).toBeUndefined();
    expect(added.rect.x! + added.rect.w! / 2).toBe(m.deck.width / 2);
    expect(added.rect.y! + added.rect.h! / 2).toBe(m.deck.height / 2);
    expect(m.selectedId).toBe('n1');
    expect(m.nextId).toBe(2);
    expect(update(m, { type: 'Undo' }).deck).toBe(m0.deck);
  });

  it('1行目を見出しの行（th）にし、残りの行を td にする。見出しも本文と同じ tbody に入れる', () => {
    expect(cellsOf(lastElement(insert(setup(), 3, 4)).html)).toEqual(['th th th th', 'td td td td', 'td td td td']);
    expect(cellsOf(lastElement(insert(setup(), 1, 2)).html)).toEqual(['th th']);
    expect(lastElement(insert(setup(), 3, 4)).html).not.toContain('<thead');
  });

  it('どの行にも表の高さの等分（%）を書き、空のセルの行も含めて広げた高さを均等に分ける', () => {
    for (const rows of [1, 3, 7]) {
      const heights = [...lastElement(insert(setup(), rows, 2)).html.matchAll(/<tr style="height: ([\d.]+)%">/g)].map((m) => Number(m[1]));
      expect(heights).toHaveLength(rows);
      expect(new Set(heights).size).toBe(1);
      expect(heights[0] * rows).toBeCloseTo(100, 1);
    }
  });

  it('見た目（セルの余白・区切り・見出し）は要素の style と html の中に持ち、テーマ CSS には足さない', () => {
    const m0 = setup();
    const added = lastElement(insert(m0, 2, 2));
    expect(added.style).toMatch(/border-collapse:\s*collapse/);
    expect(added.style).toMatch(/background:\s*rgb\(255, 255, 255\)/);

    expect(added.html).toMatch(/<th style="[^"]*padding/);
    expect(added.html).toMatch(/<td style="[^"]*padding/);
    expect(insert(m0, 2, 2).deck.css).toBe(m0.deck.css);
  });

  it('列が多いほど幅を、行が多いほど高さを広げ、最大の数でもスライドに収まる', () => {
    const small = lastElement(insert(setup(), 2, 2)).rect;
    const wide = lastElement(insert(setup(), 2, 5)).rect;
    const tall = lastElement(insert(setup(), 5, 2)).rect;
    expect(wide.w).toBeGreaterThan(small.w!);
    expect(tall.h).toBeGreaterThan(small.h!);
    const m = insert(setup(), MAX_ROWS, MAX_COLS);
    const biggest = lastElement(m).rect;
    expect(biggest.x).toBeGreaterThanOrEqual(0);
    expect(biggest.y).toBeGreaterThanOrEqual(0);
    expect(biggest.x! + biggest.w!).toBeLessThanOrEqual(m.deck.width);
    expect(biggest.y! + biggest.h!).toBeLessThanOrEqual(m.deck.height);
  });

  it('スライドの大きさが 1280x720 や 960x540 のファイルでも、最大の行・列の表がスライドに収まる（スライドの大きさは deck.html の slide-size で決まる。audit-1 #1）', () => {
    for (const size of ['1280x720', '960x540']) {
      const m0 = initModel(
        parseDeck(`<html><head><meta name="slide-size" content="${size}"></head><body><section></section></body></html>`),
        's.html',
      );
      const m = insert(m0, MAX_ROWS, MAX_COLS);
      const rect = lastElement(m).rect;
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x! + rect.w!).toBeLessThanOrEqual(m.deck.width);
      expect(rect.y! + rect.h!).toBeLessThanOrEqual(m.deck.height);
    }
  });

  it('スライドが 0 枚・テキスト編集中・ドラッグ中は何もしない', () => {
    const empty = initModel(parseDeck('<body></body>'), 'e.html');
    expect(insert(empty, 2, 2)).toBe(empty);
    const m0 = setup();
    const editing = update(m0, { type: 'EditRequested', id: m0.deck.slides[1].elements[0].id });
    expect(insert(editing, 2, 2)).toBe(editing);
    const id = m0.deck.slides[1].elements[0].id;
    const measured = update(m0, { type: 'BoxesMeasured', boxes: [{ id, x: 0, y: 0, w: 100, h: 100 }] });
    const dragging = update(measured, { type: 'DragStarted', id, handle: null, pointer: { x: 10, y: 10 } });
    expect(dragging.gesture).not.toBeNull();
    expect(insert(dragging, 2, 2)).toBe(dragging);
  });

  it('行・列の数が 1 から最大までの整数でなければ何もしない（部品は外部プラグインからも送れるため）', () => {
    const m0 = setup();
    const bad: unknown[] = [0, -1, 1.5, MAX_ROWS + 1, Number.NaN, Number.POSITIVE_INFINITY, '3', null, undefined];
    for (const value of bad) {
      expect(update(m0, { type: 'table/Inserted', rows: value, cols: 2 })).toBe(m0);
      expect(update(m0, { type: 'table/Inserted', rows: 2, cols: value })).toBe(m0);
    }
    expect(insert(m0, MAX_ROWS + 1, 2)).toBe(m0);
    expect(insert(m0, 2, MAX_COLS + 1)).toBe(m0);
  });
});

describe('土台の文字の編集・保存・読み込みとのつながり', () => {
  it('ダブルクリック（EditRequested）と Enter でテキスト編集に入れ、確定したセルの文字が Deck に残り、1回の Undo で戻る', () => {
    const m = insert(setup(), 2, 2);
    const added = lastElement(m);
    expect(update(m, { type: 'EditRequested', id: added.id }).editingId).toBe(added.id);
    const viaEnter = update(m, { type: 'KeyPressed', key: 'Enter', shift: false, mod: false });
    expect(viaEnter.editingId).toBe(added.id);
    const edited = added.html.replace('></th>', '>売上</th>');
    const committed = update(viaEnter, { type: 'TextCommitted', id: added.id, html: edited });
    expect(lastElement(committed).html).toBe(edited);
    expect(update(committed, { type: 'Undo' }).deck).toBe(m.deck);
  });

  it('保存して読み込み直すと、同じ形の表（タグ・位置・style・中身の HTML）に戻る', () => {
    const m = insert(setup(), 3, 3);
    const added = lastElement(m);
    const withText = { ...added, html: added.html.replace('></td>', '>東京 &amp; 大阪</td>') };
    const reopened = parseDeck(serializeDeck({ ...m.deck, slides: m.deck.slides.map((s, i) => (i === 1 ? { ...s, elements: [...s.elements.slice(0, -1), withText] } : s)) }));
    const back = reopened.slides[1].elements[reopened.slides[1].elements.length - 1];
    expect(back.tag).toBe('table');
    expect(back.html).toContain('東京 &amp; 大阪');
    expect({ ...back, id: withText.id }).toEqual(withText);
    expect(serializeDeck(parseDeck(serializeDeck(reopened)))).toBe(serializeDeck(reopened));
  });

  it('描画では table をスライドの直下の要素として置く（選択枠は描画した表の大きさを測る）', () => {
    const m = insert(setup(), 2, 2);
    const html = renderSlideHtml(m.deck, m.deck.slides[1]);
    const section = new DOMParser().parseFromString(html, 'text/html').querySelector('section')!;
    const rendered = section.querySelector(':scope > table[data-id="n1"]');
    expect(rendered).not.toBeNull();
    expect(rendered!.querySelectorAll('th, td')).toHaveLength(4);
  });
});
