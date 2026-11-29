import { shapes } from './plugin';

import { describe, expect, it } from 'vitest';
import { initModel } from '../../app/model';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import { serializeDeck } from '../../model/serialize';
import sample from '../../samples/sample-deck.html?raw';
import { listPlugins, registerPlugin, setPluginEnabled } from '../host';

registerPlugin(shapes, 'builtin');

const setup = () => update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: 1 });

describe('登録', () => {
  it('プラグインのモジュールを先に読み込んでも、正しく登録できる', () => {
    expect(listPlugins().map((e) => e.plugin)).toEqual([shapes]);
  });
});

describe('shapes/Inserted', () => {
  it('表示中のスライドの中央に挿入し、選択する。1回の Undo で消える', () => {
    const m0 = setup();
    const m = update(m0, { type: 'shapes/Inserted', shape: 'rect' });
    const els = m.deck.slides[1].elements;
    const added = els[els.length - 1];
    expect(added).toMatchObject({ id: 'n1', tag: 'div', attrs: { 'data-shape': 'rect' } });
    expect(added.rect).toEqual({ x: 760, y: 390, w: 400, h: 300 });
    expect(m.selectedId).toBe('n1');
    expect(m.nextId).toBe(2);
    expect(update(m, { type: 'Undo' }).deck).toBe(m0.deck);
  });

  it('矢印は SVG として挿入し、テキスト編集には入れない', () => {
    const m = update(setup(), { type: 'shapes/Inserted', shape: 'arrow' });
    const els = m.deck.slides[1].elements;
    const arrow = els[els.length - 1];
    expect(arrow.tag).toBe('svg');
    expect(update(m, { type: 'EditRequested', id: arrow.id }).editingId).toBeNull();
    expect(update(m, { type: 'KeyPressed', key: 'Enter', shift: false, mod: false }).editingId).toBeNull();
  });

  it('スライドが 0 枚・テキスト編集中は何もしない', () => {
    const empty = initModel(parseDeck('<body></body>'), 'e.html');
    expect(update(empty, { type: 'shapes/Inserted', shape: 'text' })).toBe(empty);
    const m0 = setup();
    const editing = update(m0, { type: 'EditRequested', id: m0.deck.slides[1].elements[0].id });
    expect(update(editing, { type: 'shapes/Inserted', shape: 'text' })).toBe(editing);
  });
});

const ADDED_SHAPES = ['roundrect', 'triangle', 'star', 'callout', 'line'] as const;
const DIV_SHAPES_WITH_OUTLINE_IN_STYLE = ['roundrect', 'triangle', 'star', 'callout'] as const;
const POLYGON_SHAPES = ['triangle', 'star', 'callout'] as const;
const POLYGON_SHAPES_SCALING_WITH_SIZE = ['triangle', 'star'] as const;
const PROPERTIES_THAT_MAKE_THE_SHAPE = [
  'background-color',
  'border-radius',
  'clip-path',
  'display',
  'grid-template-columns',
  'justify-content',
  'align-content',
  'text-align',
  'padding',
];
const SE_HANDLE = { hx: 1, hy: 1 } as const;

type Model = ReturnType<typeof setup>;

function inserted(shape: string) {
  const m = update(setup(), { type: 'shapes/Inserted', shape });
  return { m, added: m.deck.slides[1].elements.slice(-1)[0] };
}

function cssProperty(style: string, property: string): string {
  const probe = document.createElement('div').style;
  probe.cssText = style;
  return probe.getPropertyValue(property);
}

function polygonCoordinates(clipPath: string): string[] {
  return clipPath
    .slice('polygon('.length, -1)
    .split(/,(?![^(]*\))/)
    .flatMap((point) => point.trim().match(/calc\([^)]*\)|\S+/g) ?? []);
}

function resizedFromBottomRight(m: Model, id: string, dx: number, dy: number): Model {
  const { x = 0, y = 0, w = 0, h = 0 } = m.deck.slides[1].elements.find((e) => e.id === id)!.rect;
  const measured = update(m, { type: 'BoxesMeasured', boxes: [{ id, x, y, w, h }] });
  const started = update(measured, { type: 'DragStarted', id, handle: SE_HANDLE, pointer: { x: x + w, y: y + h } });
  const moved = update(started, { type: 'DragMoved', pointer: { x: x + w + dx, y: y + h + dy }, shift: false });
  return update(moved, { type: 'DragEnded' });
}

describe('足した図形（角丸の四角・三角形・星・吹き出し・直線）', () => {
  it.each(ADDED_SHAPES)('%s をスライドの中央に挿入して選択し、1回の Undo で消える', (shape) => {
    const m0 = setup();
    const m = update(m0, { type: 'shapes/Inserted', shape });
    const els = m.deck.slides[1].elements;
    const added = els[els.length - 1];
    expect(added.attrs['data-shape']).toBe(shape);
    const { x = 0, y = 0, w = 0, h = 0 } = added.rect;
    expect(Math.abs(x + w / 2 - m.deck.width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(y + h / 2 - m.deck.height / 2)).toBeLessThanOrEqual(1);
    expect(m.selectedId).toBe(added.id);
    expect(els).toHaveLength(m0.deck.slides[1].elements.length + 1);
    expect(update(m, { type: 'Undo' }).deck).toBe(m0.deck);
  });

  it.each(DIV_SHAPES_WITH_OUTLINE_IN_STYLE)('%s は四角・円と同じ div で、塗りと輪郭を style に持ち、文字を入れられる', (shape) => {
    const { m, added } = inserted(shape);
    expect(added.tag).toBe('div');
    expect(cssProperty(added.style, 'background-color')).not.toBe('');
    expect(cssProperty(added.style, 'border-radius') || cssProperty(added.style, 'clip-path')).not.toBe('');
    expect(update(m, { type: 'EditRequested', id: added.id }).editingId).toBe(added.id);
  });

  it.each(POLYGON_SHAPES_SCALING_WITH_SIZE)('%s の輪郭の頂点は大きさに対する % で書くので、リサイズしても形の比が崩れない', (shape) => {
    const clipPath = cssProperty(inserted(shape).added.style, 'clip-path');
    expect(clipPath).toMatch(/^polygon\(.+\)$/);
    expect(polygonCoordinates(clipPath).every((v) => v === '0' || v.endsWith('%'))).toBe(true);
  });

  it('吹き出しの尻尾の高さは px で決め、その分を下の余白にして、文字が尻尾にかからない', () => {
    const style = inserted('callout').added.style;
    const tailHeights = new Set(
      polygonCoordinates(cssProperty(style, 'clip-path'))
        .map((v) => /^calc\(100% - (\d+px)\)$/.exec(v)?.[1])
        .filter(Boolean),
    );
    expect([...tailHeights]).toEqual([cssProperty(style, 'padding-bottom')]);
    expect(polygonCoordinates(cssProperty(style, 'clip-path')).every((v) => v === '0' || v.endsWith('%') || v.startsWith('calc('))).toBe(true);
  });

  it.each(POLYGON_SHAPES)('%s は clip-path が中身の文字も切るので、入れた文字を図形の幅に対する % の1列に並べ、内側の中央に寄せる', (shape) => {
    const style = inserted(shape).added.style;
    expect(cssProperty(style, 'display')).toBe('grid');
    expect(cssProperty(style, 'grid-template-columns')).toMatch(/^\d+%$/);
    expect(cssProperty(style, 'justify-content')).toBe('center');
    expect(cssProperty(style, 'text-align')).toBe('center');
    expect(cssProperty(style, 'align-content')).not.toBe('');
  });

  it.each(POLYGON_SHAPES)('%s の余白は % で書かない（% は図形でなくスライドの幅に対する割合になり、測った大きさが広がるため）', (shape) => {
    const style = inserted(shape).added.style;
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(cssProperty(style, `padding-${side}`)).not.toContain('%');
    }
  });

  it('直線は矢印と同じ SVG で、伸ばしても線の太さが変わらず、テキスト編集には入れない', () => {
    const { m, added } = inserted('line');
    expect(added.tag).toBe('svg');
    expect(added.attrs.preserveAspectRatio).toBe('none');
    expect(added.html).toContain('vector-effect="non-scaling-stroke"');
    expect(update(m, { type: 'EditRequested', id: added.id }).editingId).toBeNull();
    expect(update(m, { type: 'KeyPressed', key: 'Enter', shift: false, mod: false }).editingId).toBeNull();
  });

  it.each(ADDED_SHAPES)('%s をリサイズしても大きさだけが変わり、形の指定は残る。1回の Undo で戻る', (shape) => {
    const { m, added } = inserted(shape);
    const resized = resizedFromBottomRight(m, added.id, 120, 60);
    const after = resized.deck.slides[1].elements.find((e) => e.id === added.id)!;
    expect(after.rect).toEqual({ ...added.rect, w: added.rect.w! + 120, h: added.rect.h! + 60 });
    expect({ tag: after.tag, attrs: after.attrs, style: after.style, html: after.html }).toEqual({
      tag: added.tag,
      attrs: added.attrs,
      style: added.style,
      html: added.html,
    });
    expect(update(resized, { type: 'Undo' }).deck).toBe(m.deck);
  });

  it.each(ADDED_SHAPES)('%s を保存して開き直しても、同じ形で残る', (shape) => {
    const { m, added } = inserted(shape);
    const reopened = parseDeck(serializeDeck(m.deck)).slides[1].elements.slice(-1)[0];
    expect({ tag: reopened.tag, attrs: reopened.attrs, rect: reopened.rect, html: reopened.html }).toEqual({
      tag: added.tag,
      attrs: added.attrs,
      rect: added.rect,
      html: added.html,
    });
    for (const property of PROPERTIES_THAT_MAKE_THE_SHAPE) {
      expect(cssProperty(reopened.style, property)).toBe(cssProperty(added.style, property));
    }
  });

  it('知らない図形の名前は何もしない（部品の外から送られても落ちない）', () => {
    const m0 = setup();
    expect(update(m0, { type: 'shapes/Inserted', shape: 'hexagon' })).toBe(m0);
    expect(update(m0, { type: 'shapes/Inserted', shape: 'toString' })).toBe(m0);
  });

  it('ドラッグ中は挿入しない', () => {
    const m0 = setup();
    const id = m0.deck.slides[1].elements[0].id;
    const measured = update(m0, { type: 'BoxesMeasured', boxes: [{ id, x: 0, y: 0, w: 100, h: 100 }] });
    const dragging = update(measured, { type: 'DragStarted', id, handle: null, pointer: { x: 50, y: 50 } });
    expect(dragging.gesture).not.toBeNull();
    expect(update(dragging, { type: 'shapes/Inserted', shape: 'star' })).toBe(dragging);
  });

  it('プラグインを無効にすると挿入されず、有効に戻すとまた挿入できる', () => {
    const m0 = setup();
    setPluginEnabled('shapes', false);
    expect(update(m0, { type: 'shapes/Inserted', shape: 'star' })).toBe(m0);
    setPluginEnabled('shapes', true);
    expect(update(m0, { type: 'shapes/Inserted', shape: 'star' })).not.toBe(m0);
  });
});
