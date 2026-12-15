import { clipboard } from './plugin';

import { describe, expect, it } from 'vitest';
import { setPluginState } from '../../app/helpers';
import { initModel, type Box, type Model } from '../../app/model';
import type { Msg } from '../../app/msg';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import { serializeDeck } from '../../model/serialize';
import sample from '../../samples/sample-deck.html?raw';
import { listPlugins, registerPlugin, setPluginEnabled } from '../host';
import { clipboardTokenOf } from './update';

registerPlugin(clipboard, 'builtin');

const SLIDE_WITH_FOUR_ELEMENTS = 2;
const BLANK_SLIDE = 3;
const BODY_PLACEHOLDER = 1;
const CIRCLE = 2;
const CIRCLE_BOX = { x: 1240, y: 300, w: 520, h: 520 };
const BODY_BOX = { x: 120, y: 260, w: 1000, h: 740 };
const PASTE_SHIFT_PX = 40;
const TOKEN = 'token-1';

const withToken =
  (type: string) =>
  (...tokenOrDefault: unknown[]) =>
    ({ type, token: tokenOrDefault.length > 0 ? tokenOrDefault[0] : TOKEN }) as Msg;
const copied = withToken('clipboard/Copied');
const cut = withToken('clipboard/Cut');
const pasted = withToken('clipboard/Pasted');

function elementsOn(m: Model, slide: number) {
  return m.deck.slides[slide].elements;
}

function lastOn(m: Model, slide: number) {
  const els = elementsOn(m, slide);
  return els[els.length - 1];
}

function selecting(index: number): Model {
  const m0 = update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: SLIDE_WITH_FOUR_ELEMENTS });
  const ids = elementsOn(m0, SLIDE_WITH_FOUR_ELEMENTS).map((e) => e.id);
  const boxes: Box[] = [
    { id: ids[0], x: 120, y: 60, w: 1680, h: 140 },
    { id: ids[1], ...BODY_BOX },
    { id: ids[2], ...CIRCLE_BOX },
    { id: ids[3], x: 1500, y: 640, w: 320, h: 240 },
  ];
  const measured = update(m0, { type: 'BoxesMeasured', boxes });
  return update(measured, { type: 'ElementSelected', id: ids[index] });
}

function run(m: Model, ...msgs: Msg[]): Model {
  return msgs.reduce(update, m);
}

describe('登録', () => {
  it('プラグインのモジュールを先に読み込んでも、正しく登録できる', () => {
    expect(listPlugins().map((e) => e.plugin)).toEqual([clipboard]);
  });
});

describe('コピー → 貼り付け', () => {
  it('コピーは Deck も履歴も変えず、プラグインの状態に覚える', () => {
    const m0 = selecting(CIRCLE);
    const m = update(m0, copied());
    expect(m.deck).toBe(m0.deck);
    expect(m.history).toBe(m0.history);
    expect(clipboardTokenOf(m)).toBe(TOKEN);
  });

  it('同じスライドに、新しい id で少しずらして入り、選択される。1回の Undo で消える', () => {
    const m0 = selecting(CIRCLE);
    const before = run(m0, copied());
    const m = update(before, pasted());
    const original = elementsOn(m0, SLIDE_WITH_FOUR_ELEMENTS)[CIRCLE];
    const added = lastOn(m, SLIDE_WITH_FOUR_ELEMENTS);
    expect(elementsOn(m, SLIDE_WITH_FOUR_ELEMENTS)).toHaveLength(5);
    expect(added.id).not.toBe(original.id);
    expect(added.id).toBe(`n${m0.nextId}`);
    expect(m.nextId).toBe(m0.nextId + 1);
    expect(added).toMatchObject({ tag: original.tag, style: original.style, attrs: original.attrs, html: original.html });
    expect(added.rect).toEqual({ ...CIRCLE_BOX, x: CIRCLE_BOX.x + PASTE_SHIFT_PX, y: CIRCLE_BOX.y + PASTE_SHIFT_PX });
    expect(m.selectedId).toBe(added.id);
    expect(m.history.past).toHaveLength(before.history.past.length + 1);
    expect(update(m, { type: 'Undo' }).deck).toBe(before.deck);
  });

  it('続けて貼るとさらにずらす。コピーし直すとずらしは最初から', () => {
    const m = run(selecting(CIRCLE), copied(), pasted(), pasted());
    expect(lastOn(m, SLIDE_WITH_FOUR_ELEMENTS).rect).toMatchObject({ x: CIRCLE_BOX.x + 2 * PASTE_SHIFT_PX, y: CIRCLE_BOX.y + 2 * PASTE_SHIFT_PX });
    const ids = new Set(elementsOn(m, SLIDE_WITH_FOUR_ELEMENTS).map((e) => e.id));
    expect(ids.size).toBe(6);

    const again = run(m, { type: 'ElementSelected', id: elementsOn(m, SLIDE_WITH_FOUR_ELEMENTS)[CIRCLE].id }, copied('token-2'), pasted('token-2'));
    expect(lastOn(again, SLIDE_WITH_FOUR_ELEMENTS).rect).toMatchObject({ x: CIRCLE_BOX.x + PASTE_SHIFT_PX, y: CIRCLE_BOX.y + PASTE_SHIFT_PX });
  });

  it('別のスライドには元と同じ位置に貼り、そこで続けて貼るとずらす。元のスライドは変わらない（audit-1 #3）', () => {
    const m0 = run(selecting(CIRCLE), copied());
    const m = run(m0, { type: 'SlideSelected', index: BLANK_SLIDE }, pasted());
    const added = lastOn(m, BLANK_SLIDE);
    expect(elementsOn(m, BLANK_SLIDE)).toHaveLength(elementsOn(m0, BLANK_SLIDE).length + 1);
    expect(added.style).toBe(elementsOn(m0, SLIDE_WITH_FOUR_ELEMENTS)[CIRCLE].style);
    expect(added.rect).toEqual(CIRCLE_BOX);
    expect(lastOn(update(m, pasted()), BLANK_SLIDE).rect).toEqual({ ...CIRCLE_BOX, x: CIRCLE_BOX.x + PASTE_SHIFT_PX, y: CIRCLE_BOX.y + PASTE_SHIFT_PX });
    expect(m.deck.slides[SLIDE_WITH_FOUR_ELEMENTS]).toBe(m0.deck.slides[SLIDE_WITH_FOUR_ELEMENTS]);
    expect(m.selectedId).toBe(added.id);
    expect(update(m, { type: 'Undo' }).deck).toBe(m0.deck);
  });

  it('何も選んでいなくても貼れる', () => {
    const m0 = run(selecting(CIRCLE), copied(), { type: 'ElementSelected', id: null });
    const m = update(m0, pasted());
    expect(elementsOn(m, SLIDE_WITH_FOUR_ELEMENTS)).toHaveLength(5);
    expect(m.selectedId).toBe(lastOn(m, SLIDE_WITH_FOUR_ELEMENTS).id);
  });

  it('プレースホルダーは data-ph を残し、測った位置と大きさを書いて、レイアウトの違うスライドでも同じ所に出る', () => {
    const m = run(selecting(BODY_PLACEHOLDER), copied(), { type: 'SlideSelected', index: BLANK_SLIDE }, pasted());
    const added = lastOn(m, BLANK_SLIDE);
    const original = elementsOn(m, SLIDE_WITH_FOUR_ELEMENTS)[BODY_PLACEHOLDER];
    expect(added.ph).toBe(original.ph);
    expect(added.html).toBe(original.html);
    expect(added.rect).toEqual(BODY_BOX);
  });

  it('続けて何度貼っても、スライドの外には出さない（audit-1 #3）', () => {
    const msgs: Msg[] = Array.from({ length: 40 }, () => pasted());
    const m = run(selecting(CIRCLE), copied(), ...msgs);
    for (const el of elementsOn(m, SLIDE_WITH_FOUR_ELEMENTS).slice(4)) {
      const { x = 0, y = 0, w = 0, h = 0 } = el.rect;
      expect(x).toBeGreaterThanOrEqual(CIRCLE_BOX.x);
      expect(y).toBeGreaterThanOrEqual(CIRCLE_BOX.y);
      expect(x + w).toBeLessThanOrEqual(m.deck.width);
      expect(y + h).toBeLessThanOrEqual(m.deck.height);
    }
  });

  it('貼った要素はファイルに書き出して読み直しても残る', () => {
    const m = run(selecting(CIRCLE), copied(), pasted());
    const reread = parseDeck(serializeDeck(m.deck));
    const rereadElements = reread.slides[SLIDE_WITH_FOUR_ELEMENTS].elements;
    const rereadLast = rereadElements[rereadElements.length - 1];
    expect(rereadLast.rect).toEqual(lastOn(m, SLIDE_WITH_FOUR_ELEMENTS).rect);
    expect(rereadLast.style).toBe(lastOn(m, SLIDE_WITH_FOUR_ELEMENTS).style);
  });
});

describe('切り取り', () => {
  it('選んだ要素を消して選択を外し、1回の Undo で戻る。あとで新しい id で貼れる', () => {
    const m0 = selecting(CIRCLE);
    const original = elementsOn(m0, SLIDE_WITH_FOUR_ELEMENTS)[CIRCLE];
    const m = update(m0, cut());
    expect(elementsOn(m, SLIDE_WITH_FOUR_ELEMENTS).map((e) => e.id)).not.toContain(original.id);
    expect(m.selectedId).toBeNull();
    expect(m.history.past).toHaveLength(m0.history.past.length + 1);
    expect(update(m, { type: 'Undo' }).deck).toBe(m0.deck);

    const p = run(m, { type: 'SlideSelected', index: BLANK_SLIDE }, pasted());
    const added = lastOn(p, BLANK_SLIDE);
    expect(added.id).not.toBe(original.id);
    expect(added.style).toBe(original.style);
    expect(added.rect).toEqual(CIRCLE_BOX);
    expect(p.history.past).toHaveLength(m.history.past.length + 1);
  });

  it('同じスライドに貼ると、1回目は元の位置、続けて貼るとずらす（audit-1 #3）', () => {
    const m = run(selecting(CIRCLE), cut(), pasted());
    expect(lastOn(m, SLIDE_WITH_FOUR_ELEMENTS).rect).toEqual(CIRCLE_BOX);
    const again = update(m, pasted());
    expect(lastOn(again, SLIDE_WITH_FOUR_ELEMENTS).rect).toEqual({ ...CIRCLE_BOX, x: CIRCLE_BOX.x + PASTE_SHIFT_PX, y: CIRCLE_BOX.y + PASTE_SHIFT_PX });
  });
});

describe('何もしないとき（Model をそのまま返す）', () => {
  it('選択なしのコピー・切り取り', () => {
    const m0 = update(selecting(CIRCLE), { type: 'ElementSelected', id: null });
    expect(update(m0, copied())).toBe(m0);
    expect(update(m0, cut())).toBe(m0);
  });

  it('まだ何もコピーしていない貼り付け', () => {
    const m0 = selecting(CIRCLE);
    expect(update(m0, pasted())).toBe(m0);
  });

  it('テキストの編集中・ドラッグ中のコピー・切り取り・貼り付け', () => {
    const withClip = run(selecting(CIRCLE), copied());
    const circleId = elementsOn(withClip, SLIDE_WITH_FOUR_ELEMENTS)[CIRCLE].id;
    const editing = update(withClip, { type: 'EditRequested', id: elementsOn(withClip, SLIDE_WITH_FOUR_ELEMENTS)[BODY_PLACEHOLDER].id });
    expect(editing.editingId).not.toBeNull();
    const dragging = update(withClip, { type: 'DragStarted', id: circleId, handle: null, pointer: { x: 1300, y: 400 } });
    expect(dragging.gesture).not.toBeNull();
    for (const busy of [editing, dragging]) {
      expect(update(busy, copied('token-2'))).toBe(busy);
      expect(update(busy, cut('token-2'))).toBe(busy);
      expect(update(busy, pasted())).toBe(busy);
    }
  });

  it('プラグインを無効にしている間', () => {
    const withClip = run(selecting(CIRCLE), copied());
    setPluginEnabled('clipboard', false);
    try {
      expect(update(withClip, pasted())).toBe(withClip);
      expect(update(withClip, cut())).toBe(withClip);
    } finally {
      setPluginEnabled('clipboard', true);
    }
  });

  it('Ctrl+C・Ctrl+X・Ctrl+V のキーそのものでは Model を変えない（ブラウザに copy・cut・paste の出来事を出させるため）', () => {
    const m0 = run(selecting(CIRCLE), copied());
    for (const key of ['c', 'x', 'v', 'C', 'V']) {
      expect(update(m0, { type: 'KeyPressed', key, shift: false, mod: true })).toBe(m0);
    }
  });
});

describe('外から来る値', () => {
  it('token が空でない文字列でないコピー・切り取りは何もしない', () => {
    const m0 = selecting(CIRCLE);
    for (const token of [undefined, null, 1, '', {}, ['x']]) {
      expect(update(m0, copied(token))).toBe(m0);
      expect(update(m0, cut(token))).toBe(m0);
    }
  });

  it('覚えている token と違う貼り付けは何もしない（ほかのウィンドウや、ほかのページが付けた印）', () => {
    const m0 = run(selecting(CIRCLE), copied());
    for (const token of ['other', undefined, 1, '']) {
      expect(update(m0, pasted(token))).toBe(m0);
    }
  });

  it('プラグインの状態が壊れていたら、貼り付けは何もしない', () => {
    const m0 = run(selecting(CIRCLE), copied());
    const good = m0.plugins.clipboard as Record<string, unknown>;
    const goodElement = good.element as Record<string, unknown>;
    const broken: unknown[] = [
      null,
      'x',
      { ...good, token: 1 },
      { ...good, sourceSlideId: 1 },
      { ...good, originalStaysOnSourceSlide: 'yes' },
      { ...good, pastesBySlide: null },
      { ...good, pastesBySlide: { s1: -1 } },
      { ...good, pastesBySlide: { s1: 1.5 } },
      { ...good, element: null },
      { ...good, element: { ...goodElement, tag: 1 } },
      { ...good, element: { ...goodElement, rect: null } },
      { ...good, element: { ...goodElement, rect: { x: '1' } } },
      { ...good, element: { ...goodElement, attrs: null } },
      { ...good, element: { ...goodElement, attrs: { src: 1 } } },
      { ...good, element: { ...goodElement, style: 1 } },
      { ...good, element: { ...goodElement, html: undefined } },
      { ...good, element: { ...goodElement, ph: 1 } },
    ];
    for (const state of broken) {
      const m = setPluginState(m0, 'clipboard', state);
      expect(update(m, pasted())).toBe(m);
      expect(clipboardTokenOf(m)).toBeNull();
    }
  });
});
