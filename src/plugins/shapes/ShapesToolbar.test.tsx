import { shapes } from './plugin';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initModel, type Model } from '../../app/model';
import type { Msg } from '../../app/msg';
import { parseDeck } from '../../model/parse';
import sample from '../../samples/sample-deck.html?raw';
import { registerPlugin } from '../host';
import { ShapesToolbar } from './ShapesToolbar';

registerPlugin(shapes, 'builtin');

const ALWAYS_SHOWN = ['テキストボックスを挿入', '四角を挿入', '円を挿入', '矢印を挿入'];
const OPEN_MORE = 'ほかの図形を開く';
const CLOSE_MORE = 'ほかの図形を閉じる';
const IN_MORE = ['角丸の四角を挿入', '三角形を挿入', '星を挿入', '吹き出しを挿入', '直線を挿入'];

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const render = (model: Model, dispatch: (msg: Msg) => void) =>
  act(async () => root.render(<ShapesToolbar model={model} dispatch={dispatch} />));
const labels = () => [...container.querySelectorAll('button')].map((b) => b.title);
const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[title="${label}"]`)!;

describe('ShapesToolbar（図形のボタン）', () => {
  it('はじめは既存の4つと開閉のボタンだけを出し、ほかの図形は閉じている', async () => {
    await render(initModel(parseDeck(sample), 't.html'), () => {});
    expect(labels()).toEqual([...ALWAYS_SHOWN, OPEN_MORE]);
    expect([...container.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['テキスト', '四角', '円', '矢印', 'ほかの図形']);
    expect(button(OPEN_MORE).getAttribute('aria-expanded')).toBe('false');
  });

  it('開くと足した図形のボタンが並び、押すとその図形の挿入を送る。もう一度押すと閉じる', async () => {
    const dispatch = vi.fn();
    await render(initModel(parseDeck(sample), 't.html'), dispatch);
    await act(async () => button(OPEN_MORE).click());
    expect(labels()).toEqual([...ALWAYS_SHOWN, CLOSE_MORE, ...IN_MORE]);
    expect(button(CLOSE_MORE).getAttribute('aria-expanded')).toBe('true');
    for (const label of IN_MORE) expect(button(label).title).toBe(label);
    await act(async () => button('星を挿入').click());
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'shapes/Inserted', shape: 'star' });
    await act(async () => button(CLOSE_MORE).click());
    expect(labels()).toEqual([...ALWAYS_SHOWN, OPEN_MORE]);
  });

  it('スライドが 0 枚なら挿入のボタンは押せない（開閉はできる）', async () => {
    await render(initModel(parseDeck('<body></body>'), 'e.html'), () => {});
    await act(async () => button(OPEN_MORE).click());
    for (const label of [...ALWAYS_SHOWN, ...IN_MORE]) expect(button(label).disabled).toBe(true);
    expect(button(CLOSE_MORE).disabled).toBe(false);
  });
});
