import { arrange } from './plugin';

import { describe, expect, it } from 'vitest';
import type { Box } from '../../app/model';
import { initModel, type Model } from '../../app/model';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import { serializeDeck } from '../../model/serialize';
import sample from '../../samples/sample-deck.html?raw';
import { listPlugins, registerPlugin, setPluginEnabled } from '../host';
import { canAlign } from './update';

registerPlugin(arrange, 'builtin');

const SLIDE_WITH_FOUR_ELEMENTS = 2;
const TITLE_PLACEHOLDER = 0;
const BODY_PLACEHOLDER = 1;
const CIRCLE = 2;
const NATURAL_SIZE_NOT_WRITTEN_IN_FILE = { x: 1240, y: 300, w: 300, h: 100 };

function onSlideWithFourElements(): Model {
  return update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: SLIDE_WITH_FOUR_ELEMENTS });
}

function idsInOrder(m: Model): string[] {
  return m.deck.slides[SLIDE_WITH_FOUR_ELEMENTS].elements.map((e) => e.id);
}

function measured(m: Model, circle: Omit<Box, 'id'>): Model {
  const ids = idsInOrder(m);
  const boxes = [
    { x: 120, y: 60, w: 1680, h: 140 },
    { x: 120, y: 260, w: 1000, h: 740 },
    circle,
    { x: 1500, y: 640, w: 320, h: 240 },
  ];
  return update(m, { type: 'BoxesMeasured', boxes: boxes.map((b, i) => ({ id: ids[i], ...b })) });
}

function selecting(index: number): Model {
  const m = measured(onSlideWithFourElements(), NATURAL_SIZE_NOT_WRITTEN_IN_FILE);
  return update(m, { type: 'ElementSelected', id: idsInOrder(m)[index] });
}

function rectOf(m: Model, index: number) {
  return m.deck.slides[SLIDE_WITH_FOUR_ELEMENTS].elements[index].rect;
}

describe('登録', () => {
  it('プラグインのモジュールを先に読み込んでも、正しく登録できる', () => {
    expect(listPlugins().map((e) => e.plugin)).toEqual([arrange]);
  });
});

describe('arrange/Aligned（スライドに対してそろえる）', () => {
  it.each([
    ['left', { x: 0 }],
    ['center', { x: (1920 - 300) / 2 }],
    ['right', { x: 1920 - 300 }],
    ['top', { y: 0 }],
    ['middle', { y: (1080 - 100) / 2 }],
    ['bottom', { y: 1080 - 100 }],
  ] as const)('%s: ファイルに書いた大きさでなく描画後に測った大きさでそろえ、もう一方の軸と大きさは変えない。1回の Undo で戻る', (edge, moved) => {
    const m0 = selecting(CIRCLE);
    const before = rectOf(m0, CIRCLE);
    const m = update(m0, { type: 'arrange/Aligned', edge });
    expect(rectOf(m, CIRCLE)).toEqual({ ...before, ...moved });
    expect(m.selectedId).toBe(m0.selectedId);
    expect(m.history.past).toHaveLength(m0.history.past.length + 1);
    expect(update(m, { type: 'Undo' }).deck).toBe(m0.deck);
  });

  it('中央にそろえて半端な px になるときは、整数の px に丸める', () => {
    const m0 = update(measured(onSlideWithFourElements(), { x: 10, y: 10, w: 301, h: 101 }), {
      type: 'ElementSelected',
      id: idsInOrder(onSlideWithFourElements())[CIRCLE],
    });
    const centered = update(update(m0, { type: 'arrange/Aligned', edge: 'center' }), { type: 'arrange/Aligned', edge: 'middle' });
    expect(Number.isInteger(rectOf(centered, CIRCLE).x)).toBe(true);
    expect(Number.isInteger(rectOf(centered, CIRCLE).y)).toBe(true);
  });

  it('大きさが書かれていない要素でも、位置だけを書き足して大きさは書き足さない', () => {
    const m0 = selecting(CIRCLE);
    const withoutSize: Model = {
      ...m0,
      deck: {
        ...m0.deck,
        slides: m0.deck.slides.map((s, i) =>
          i === SLIDE_WITH_FOUR_ELEMENTS
            ? { ...s, elements: s.elements.map((e, j) => (j === CIRCLE ? { ...e, rect: { x: 1240, y: 300 } } : e)) }
            : s,
        ),
      },
    };
    const m = update(withoutSize, { type: 'arrange/Aligned', edge: 'right' });
    expect(rectOf(m, CIRCLE)).toEqual({ x: 1620, y: 300 });
  });

  it('プレースホルダーは、レイアウトから継承した位置と同じなら上書きを書き足さず、履歴に積まない', () => {
    const m0 = selecting(TITLE_PLACEHOLDER);
    expect(rectOf(m0, TITLE_PLACEHOLDER)).toEqual({});
    expect(update(m0, { type: 'arrange/Aligned', edge: 'center' })).toBe(m0);
  });

  it('プレースホルダーを動かすと、動かした軸の位置だけを上書きする', () => {
    const m = update(selecting(BODY_PLACEHOLDER), { type: 'arrange/Aligned', edge: 'left' });
    expect(rectOf(m, BODY_PLACEHOLDER)).toEqual({ w: 1000, x: 0 });
  });

  it('すでにそろっているときは何もしない（履歴に積まない）', () => {
    const m1 = update(selecting(CIRCLE), { type: 'arrange/Aligned', edge: 'left' });
    const remeasured = measured(m1, { ...NATURAL_SIZE_NOT_WRITTEN_IN_FILE, x: 0 });
    expect(update(remeasured, { type: 'arrange/Aligned', edge: 'left' })).toBe(remeasured);
  });

  it('まだ測っていない要素は動かさない', () => {
    const m0 = onSlideWithFourElements();
    const selected = update(m0, { type: 'ElementSelected', id: idsInOrder(m0)[CIRCLE] });
    expect(update(selected, { type: 'arrange/Aligned', edge: 'left' })).toBe(selected);
  });

  it('保存して開き直しても、そろえた位置が残る', () => {
    const m = update(update(selecting(CIRCLE), { type: 'arrange/Aligned', edge: 'right' }), { type: 'arrange/Aligned', edge: 'bottom' });
    const reopened = parseDeck(serializeDeck(m.deck));
    expect(reopened.slides[SLIDE_WITH_FOUR_ELEMENTS].elements[CIRCLE].rect).toEqual({ x: 1620, y: 980, w: 520, h: 520 });
  });
});

describe('効かないとき', () => {
  const EDGES = ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const;

  it.each(EDGES)('選択していないときは何もしない: %s', (edge) => {
    const m0 = update(selecting(CIRCLE), { type: 'ElementSelected', id: null });
    expect(update(m0, { type: 'arrange/Aligned', edge })).toBe(m0);
  });

  it.each(EDGES)('テキスト編集中は何もしない: %s', (edge) => {
    const m0 = selecting(BODY_PLACEHOLDER);
    const editing = update(m0, { type: 'EditRequested', id: idsInOrder(m0)[BODY_PLACEHOLDER] });
    expect(editing.editingId).not.toBeNull();
    expect(update(editing, { type: 'arrange/Aligned', edge })).toBe(editing);
  });

  it.each(EDGES)('ドラッグ中は何もしない: %s', (edge) => {
    const m0 = selecting(CIRCLE);
    const dragging = update(m0, { type: 'DragStarted', id: idsInOrder(m0)[CIRCLE], handle: null, pointer: { x: 1300, y: 400 } });
    expect(dragging.gesture).not.toBeNull();
    expect(update(dragging, { type: 'arrange/Aligned', edge })).toBe(dragging);
  });

  it('選択中の id が表示中のスライドに無いときは何もしない', () => {
    const m0 = { ...selecting(CIRCLE), selectedId: 'not-on-this-slide' };
    expect(update(m0, { type: 'arrange/Aligned', edge: 'left' })).toBe(m0);
  });

  it('知らない向きは何もしない（部品の外から送られても落ちない）', () => {
    const m0 = selecting(CIRCLE);
    expect(update(m0, { type: 'arrange/Aligned', edge: 'diagonal' })).toBe(m0);
  });

  it('プラグインを無効にすると効かず、有効に戻すとまた効く', () => {
    const m0 = selecting(CIRCLE);
    setPluginEnabled('arrange', false);
    expect(update(m0, { type: 'arrange/Aligned', edge: 'left' })).toBe(m0);
    setPluginEnabled('arrange', true);
    expect(update(m0, { type: 'arrange/Aligned', edge: 'left' })).not.toBe(m0);
  });
});

describe('canAlign（部品の有効・無効）', () => {
  it('選択中で、測った大きさがあり、ドラッグ・編集中でないときだけ使える', () => {
    expect(canAlign(selecting(CIRCLE))).toBe(true);
    expect(canAlign(update(selecting(CIRCLE), { type: 'ElementSelected', id: null }))).toBe(false);
    const m0 = selecting(BODY_PLACEHOLDER);
    expect(canAlign(update(m0, { type: 'EditRequested', id: idsInOrder(m0)[BODY_PLACEHOLDER] }))).toBe(false);
    const unmeasured = onSlideWithFourElements();
    expect(canAlign(update(unmeasured, { type: 'ElementSelected', id: idsInOrder(unmeasured)[CIRCLE] }))).toBe(false);
  });
});
