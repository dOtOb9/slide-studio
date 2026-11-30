import { clipboard } from './plugin';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initModel, type Model } from '../../app/model';
import type { Msg } from '../../app/msg';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import type { PluginContext } from '../../plugin-api';
import sample from '../../samples/sample-deck.html?raw';
import { registerPlugin } from '../host';
import { listenPasteAndDrop } from '../images/events';
import { images } from '../images/plugin';
import { CLIPBOARD_MARK_TYPE, listenCopyCutPaste } from './events';
import { clipboardTokenOf } from './update';

registerPlugin(clipboard, 'builtin');
registerPlugin(images, 'builtin');

const SLIDE_WITH_FOUR_ELEMENTS = 2;
const CIRCLE = 2;

type ClipboardStub = DataTransfer & { written: Record<string, string> };

function clipboardStubSinceJsdomHasNone(content: Record<string, string> = {}, files: File[] = []): ClipboardStub {
  const written: Record<string, string> = {};
  const types = [...Object.keys(content), ...(files.length > 0 ? ['Files'] : [])];
  return {
    written,
    files,
    items: [],
    types,
    getData: (type: string) => content[type] ?? '',
    setData: (type: string, value: string) => {
      written[type] = value;
    },
  } as unknown as ClipboardStub;
}

function fire(type: 'copy' | 'cut' | 'paste', target: EventTarget, data: ClipboardStub) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'clipboardData', { value: data });
  target.dispatchEvent(e);
  return e;
}

const png = (name: string) => new File([name], name, { type: 'image/png' });

function circleSelected(): Model {
  const m = update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: SLIDE_WITH_FOUR_ELEMENTS });
  return update(m, { type: 'ElementSelected', id: m.deck.slides[SLIDE_WITH_FOUR_ELEMENTS].elements[CIRCLE].id });
}

let model: Model;
let slideArea: HTMLElement | null = null;
const ctx: PluginContext = {
  getModel: () => model,
  dispatch: (msg: Msg) => {
    model = update(model, msg);
  },
  subscribe: () => () => {},
  slideArea: () => slideArea,
};

let tokens = 0;
const nextToken = () => `t${++tokens}`;
const countOnSlide = () => model.deck.slides[SLIDE_WITH_FOUR_ELEMENTS].elements.length;

let stop: () => void;
let body: HTMLElement;

beforeEach(() => {
  model = circleSelected();
  slideArea = null;
  body = document.createElement('div');
  document.body.append(body);
  stop = listenCopyCutPaste(ctx, nextToken);
});

afterEach(() => {
  stop();
  getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('コピー・切り取り（copy・cut の出来事）', () => {
  it('選んだ要素を覚え、クリップボードには自分の印だけを書き、ブラウザのコピーを止める', () => {
    const data = clipboardStubSinceJsdomHasNone();
    const e = fire('copy', body, data);
    expect(e.defaultPrevented).toBe(true);
    expect(clipboardTokenOf(model)).toBe(`t${tokens}`);
    expect(data.written).toEqual({ [CLIPBOARD_MARK_TYPE]: `t${tokens}` });
  });

  it('切り取りは要素を消し、印を書く', () => {
    const data = clipboardStubSinceJsdomHasNone();
    const e = fire('cut', body, data);
    expect(e.defaultPrevented).toBe(true);
    expect(countOnSlide()).toBe(3);
    expect(data.written[CLIPBOARD_MARK_TYPE]).toBe(clipboardTokenOf(model));
  });

  it('何も選んでいなければ、ブラウザのふつうのコピーのまま', () => {
    model = update(model, { type: 'ElementSelected', id: null });
    const data = clipboardStubSinceJsdomHasNone();
    const e = fire('copy', body, data);
    expect(e.defaultPrevented).toBe(false);
    expect(data.written).toEqual({});
    expect(clipboardTokenOf(model)).toBeNull();
  });

  it('入力欄・テキストの編集中は、ブラウザのふつうのコピー・切り取りのまま', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    body.append(input, textarea, editable);
    for (const target of [input, textarea, editable]) {
      for (const type of ['copy', 'cut'] as const) {
        const before = model;
        const e = fire(type, target, clipboardStubSinceJsdomHasNone());
        expect(e.defaultPrevented).toBe(false);
        expect(model).toBe(before);
      }
    }
    model = update(model, { type: 'EditRequested', id: model.deck.slides[SLIDE_WITH_FOUR_ELEMENTS].elements[0].id });
    const editing = model;
    expect(fire('copy', body, clipboardStubSinceJsdomHasNone()).defaultPrevented).toBe(false);
    expect(fire('cut', body, clipboardStubSinceJsdomHasNone()).defaultPrevented).toBe(false);
    expect(model).toBe(editing);
  });

  it('要素を選んだまま画面の文字をドラッグで選んで Ctrl+C・Ctrl+X を押すと、ブラウザのふつうのコピーのまま（クリップボードを印で上書きしない。audit-1 #1）', () => {
    const staticText = document.createElement('p');
    staticText.textContent = 'プラグインの説明';
    body.append(staticText);
    getSelection()!.selectAllChildren(staticText);
    for (const type of ['copy', 'cut'] as const) {
      const before = model;
      const data = clipboardStubSinceJsdomHasNone();
      const e = fire(type, staticText, data);
      expect(e.defaultPrevented).toBe(false);
      expect(data.written).toEqual({});
      expect(model).toBe(before);
    }
  });

  it('文字の選択がスライドの描かれている所の中なら、要素のコピーのまま', () => {
    slideArea = document.createElement('main');
    const textInSlide = document.createElement('p');
    textInSlide.textContent = 'スライドの文字';
    slideArea.append(textInSlide);
    body.append(slideArea);
    getSelection()!.selectAllChildren(textInSlide);
    const data = clipboardStubSinceJsdomHasNone();
    const e = fire('copy', body, data);
    expect(e.defaultPrevented).toBe(true);
    expect(data.written[CLIPBOARD_MARK_TYPE]).toBe(clipboardTokenOf(model));
  });

  it('クリップボードの中身が渡ってこない出来事は無視する', () => {
    const e = new Event('copy', { bubbles: true, cancelable: true });
    body.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(clipboardTokenOf(model)).toBeNull();
  });
});

describe('貼り付け（paste の出来事）', () => {
  function copyThenMark() {
    const data = clipboardStubSinceJsdomHasNone();
    fire('copy', body, data);
    return data.written;
  }

  it('自分の印があれば要素を貼り、ブラウザの貼り付けを止める', () => {
    const mark = copyThenMark();
    const e = fire('paste', body, clipboardStubSinceJsdomHasNone(mark));
    expect(e.defaultPrevented).toBe(true);
    expect(countOnSlide()).toBe(5);
  });

  it('印が無い（あとでほかのアプリでコピーした）なら何もしない', () => {
    copyThenMark();
    const before = model;
    const e = fire('paste', body, clipboardStubSinceJsdomHasNone({ 'text/plain': 'よそのテキスト' }));
    expect(e.defaultPrevented).toBe(false);
    expect(model).toBe(before);
  });

  it('印が今覚えているものと違うなら何もしない', () => {
    copyThenMark();
    const before = model;
    const e = fire('paste', body, clipboardStubSinceJsdomHasNone({ [CLIPBOARD_MARK_TYPE]: 'other-window' }));
    expect(e.defaultPrevented).toBe(false);
    expect(model).toBe(before);
  });

  function listenImagesThen(order: 'images first as in builtin' | 'clipboard first') {
    const insert = vi.fn(async () => {});
    if (order === 'images first as in builtin') {
      stop();
      const stopImages = listenPasteAndDrop(ctx, insert);
      const stopClipboard = listenCopyCutPaste(ctx, nextToken);
      stop = () => {
        stopClipboard();
        stopImages();
      };
    } else {
      const stopClipboard = stop;
      const stopImages = listenPasteAndDrop(ctx, insert);
      stop = () => {
        stopImages();
        stopClipboard();
      };
    }
    return insert;
  }

  it.each(['images first as in builtin', 'clipboard first'] as const)(
    'クリップボードに画像があれば、印があっても横取りせず画像のプラグインに任せ、画像が無ければ要素を貼る（聞く順: %s。audit-1 #2）',
    (order) => {
      const insert = listenImagesThen(order);
      const mark = copyThenMark();
      const before = model;
      const image = png('shot.png');
      const withImage = fire('paste', body, clipboardStubSinceJsdomHasNone(mark, [image]));
      expect(insert).toHaveBeenCalledWith([image], ctx.dispatch);
      expect(withImage.defaultPrevented).toBe(true);
      expect(model).toBe(before);

      const markOnly = fire('paste', body, clipboardStubSinceJsdomHasNone(mark));
      expect(insert).toHaveBeenCalledTimes(1);
      expect(markOnly.defaultPrevented).toBe(true);
      expect(countOnSlide()).toBe(5);
    },
  );

  it('入力欄・テキストの編集中は、ブラウザのふつうの貼り付けのまま', () => {
    const mark = copyThenMark();
    const input = document.createElement('input');
    body.append(input);
    const before = model;
    expect(fire('paste', input, clipboardStubSinceJsdomHasNone(mark)).defaultPrevented).toBe(false);
    expect(model).toBe(before);

    model = update(model, { type: 'EditRequested', id: model.deck.slides[SLIDE_WITH_FOUR_ELEMENTS].elements[0].id });
    const editing = model;
    expect(fire('paste', body, clipboardStubSinceJsdomHasNone(mark)).defaultPrevented).toBe(false);
    expect(model).toBe(editing);
  });

  it('止めたあとは出来事を聞かない（無効にしたとき）', () => {
    const mark = copyThenMark();
    stop();
    const before = model;
    expect(fire('paste', body, clipboardStubSinceJsdomHasNone(mark)).defaultPrevented).toBe(false);
    expect(fire('copy', body, clipboardStubSinceJsdomHasNone()).defaultPrevented).toBe(false);
    expect(model).toBe(before);
  });
});
