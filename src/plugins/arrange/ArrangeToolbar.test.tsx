import { arrange } from './plugin';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initModel, type Model } from '../../app/model';
import type { Msg } from '../../app/msg';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import sample from '../../samples/sample-deck.html?raw';
import { registerPlugin } from '../host';
import { ArrangeToolbar } from './ArrangeToolbar';

registerPlugin(arrange, 'builtin');

const OPEN = '配置のボタンを開く';
const CLOSE = '配置のボタンを閉じる';
const ALIGN_LABELS = [
  'スライドの左にそろえる',
  'スライドの左右中央にそろえる',
  'スライドの右にそろえる',
  'スライドの上にそろえる',
  'スライドの上下中央にそろえる',
  'スライドの下にそろえる',
];
const RESTACK_LABELS = ['最前面へ移動', '前面へ移動', '背面へ移動', '最背面へ移動'];
const VISIBLE_LABELS = ['配置', '左端', '左右中央', '右端', '上端', '上下中央', '下端', '最前面', '前面へ', '背面へ', '最背面'];
const SLIDE_WITH_FOUR_ELEMENTS = 2;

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
  act(async () => root.render(<ArrangeToolbar model={model} dispatch={dispatch} />));
const labels = () => [...container.querySelectorAll('button')].map((b) => b.title);
const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[title="${label}"]`)!;

function selectingElementAt(index: number): Model {
  const m0 = update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: SLIDE_WITH_FOUR_ELEMENTS });
  return update(m0, { type: 'ElementSelected', id: m0.deck.slides[SLIDE_WITH_FOUR_ELEMENTS].elements[index].id });
}

describe('ArrangeToolbar（配置のボタン）', () => {
  it('開くと、そろえる6つの後に重なり順の4つが並び、どれもアイコンの下に短いラベルがあり、説明は title に書く', async () => {
    await render(selectingElementAt(2), () => {});
    expect(labels()).toEqual([OPEN]);
    await act(async () => button(OPEN).click());
    expect(labels()).toEqual([CLOSE, ...ALIGN_LABELS, ...RESTACK_LABELS]);
    expect([...container.querySelectorAll('button')].map((b) => b.textContent)).toEqual(VISIBLE_LABELS);
    for (const label of RESTACK_LABELS) {
      expect(button(label).className).toBe('icon-button');
      expect(button(label).hasAttribute('aria-label')).toBe(false);
      expect(button(label).querySelector('svg')).not.toBeNull();
    }
  });

  it('押すと、その向きの重なり順の変更を送る', async () => {
    const dispatch = vi.fn();
    await render(selectingElementAt(2), dispatch);
    await act(async () => button(OPEN).click());
    const sent = [];
    for (const label of RESTACK_LABELS) {
      await act(async () => button(label).click());
      sent.push(dispatch.mock.lastCall?.[0]);
    }
    expect(sent).toEqual([
      { type: 'arrange/Restacked', to: 'front' },
      { type: 'arrange/Restacked', to: 'forward' },
      { type: 'arrange/Restacked', to: 'backward' },
      { type: 'arrange/Restacked', to: 'back' },
    ]);
  });

  it('いちばん前の要素では前へのボタンが、いちばん後ろの要素では後ろへのボタンが押せない', async () => {
    const disabled = () => RESTACK_LABELS.map((label) => button(label).disabled);
    await render(selectingElementAt(3), () => {});
    await act(async () => button(OPEN).click());
    expect(disabled()).toEqual([true, true, false, false]);
    await render(selectingElementAt(0), () => {});
    expect(disabled()).toEqual([false, false, true, true]);
  });

  it('選択していないときは、重なり順のボタンはどれも押せない', async () => {
    await render(initModel(parseDeck(sample), 't.html'), () => {});
    await act(async () => button(OPEN).click());
    expect(RESTACK_LABELS.map((label) => button(label).disabled)).toEqual([true, true, true, true]);
  });
});
