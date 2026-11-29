import { format } from './plugin';

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initModel, type Model } from '../../app/model';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import sample from '../../samples/sample-deck.html?raw';
import { registerPlugin } from '../host';
import { FormatToolbar } from './FormatToolbar';

registerPlugin(format, 'builtin');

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
  container.remove();
  vi.unstubAllGlobals();
});

function selectingCircle(): Model {
  const m = update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: 2 });
  return update(m, { type: 'ElementSelected', id: m.deck.slides[2].elements[2].id });
}

function render(model: Model) {
  act(() => root.render(createElement(FormatToolbar, { model, dispatch: () => {} })));
}

function openFillPalette() {
  const button = container.querySelector<HTMLButtonElement>('button[aria-label="塗り"]')!;
  button.focus();
  act(() => button.click());
  return button;
}

describe('色のパレット（audit-1 #1）', () => {
  it('パレットを開いた直後（押したボタンにフォーカスがある）の Esc は、パレットを閉じ、土台の window まで届かない', () => {
    const escapesReachingWindow: string[] = [];
    const onWindowKeyDown = (e: KeyboardEvent) => escapesReachingWindow.push(e.key);
    window.addEventListener('keydown', onWindowKeyDown);
    try {
      render(selectingCircle());
      const button = openFillPalette();
      expect(container.querySelector('.format-palette')).not.toBeNull();
      act(() => {
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(container.querySelector('.format-palette')).toBeNull();
      expect(escapesReachingWindow).toEqual([]);
    } finally {
      window.removeEventListener('keydown', onWindowKeyDown);
    }
  });

  it('パレットを開いたまま選択が外れ、また選んだとき、パレットが勝手に開き直さない', () => {
    const selected = selectingCircle();
    render(selected);
    openFillPalette();
    render(update(selected, { type: 'ElementSelected', id: null }));
    expect(container.querySelector('.format-palette')).toBeNull();
    render(selected);
    expect(container.querySelector('.format-palette')).toBeNull();
  });
});

describe('文字の大きさの欄（audit-1 #3）', () => {
  it('px 以外で書かれた大きさは書いてあるまま出し、「指定しない」を選ぶと消す Msg を送る', () => {
    const m0 = selectingCircle();
    const withEm: Model = {
      ...m0,
      deck: {
        ...m0.deck,
        slides: m0.deck.slides.map((s, i) =>
          i === 2 ? { ...s, elements: s.elements.map((e) => (e.id === m0.selectedId ? { ...e, style: 'font-size:2em' } : e)) } : s,
        ),
      },
    };
    const sent: unknown[] = [];
    act(() => root.render(createElement(FormatToolbar, { model: withEm, dispatch: (msg) => sent.push(msg) })));
    expect(container.querySelector('.format-size-value')?.textContent).toBe('2em');
    const select = container.querySelector<HTMLSelectElement>('select')!;
    expect(select.selectedOptions[0].textContent).toBe('2em');
    act(() => {
      select.value = '';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(sent).toEqual([{ type: 'format/FontSizeSet', px: null }]);
  });
});
