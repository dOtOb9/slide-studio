import { search } from './plugin';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initModel, type Model } from '../../app/model';
import type { Msg } from '../../app/msg';
import { update } from '../../app/update';
import { TEXT_INPUT_TYPE_WHERE_SHORTCUTS_ARE_OFF } from '../../hooks/useKeyboard';
import { parseDeck } from '../../model/parse';
import sample from '../../samples/sample-deck.html?raw';
import { registerPlugin } from '../host';
import { LABELS, TEXT_INPUT_TYPE_THAT_TURNS_APP_SHORTCUTS_OFF, TITLES } from './panel';
import { SearchToolbar } from './SearchToolbar';
import { searchStatusOf } from './update';

vi.mock('./update', async (importActual) => {
  const actual = await importActual<typeof import('./update')>();
  return { ...actual, searchStatusOf: vi.fn(actual.searchStatusOf) };
});

registerPlugin(search, 'builtin');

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

const sampleModel = () => initModel(parseDeck(sample), 't.html');
const render = (model: Model, dispatch: (msg: Msg) => void) =>
  act(async () => root.render(<SearchToolbar model={model} dispatch={dispatch} />));
const button = (label: string) =>
  [...container.querySelectorAll('button')].find((b) => b.querySelector('.icon-button-label')?.textContent === label)!;
const input = (label: string) => container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const status = () => container.querySelector('[role="status"]')?.textContent;

async function type(label: string, value: string) {
  const field = input(label);
  const setValueLikeTheBrowserSoReactSeesTheChange = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setValueLikeTheBrowserSoReactSeesTheChange.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const press = (target: Element, key: string) =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });

describe('SearchToolbar（検索と置換の部品）', () => {
  it('はじめは開閉のボタンだけで、開くと入力欄2つとラベル付きのボタン3つが出て、検索する文字の欄に入る', async () => {
    await render(sampleModel(), () => {});
    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(button(LABELS.toggle).getAttribute('aria-expanded')).toBe('false');
    await act(async () => button(LABELS.toggle).click());
    expect(button(LABELS.toggle).getAttribute('aria-expanded')).toBe('true');
    for (const key of ['next', 'replace', 'replaceAll'] as const) {
      expect(button(LABELS[key]).title).toBe(TITLES[key]);
      expect(button(LABELS[key]).querySelector('svg')).not.toBeNull();
      expect(button(LABELS[key]).textContent).toBe(LABELS[key]);
    }
    expect(document.activeElement).toBe(input(LABELS.query));
  });

  it('入力欄は、土台のキー操作（Delete・矢印など）が効かない種類にする', async () => {
    expect(TEXT_INPUT_TYPE_THAT_TURNS_APP_SHORTCUTS_OFF).toBe(TEXT_INPUT_TYPE_WHERE_SHORTCUTS_ARE_OFF);
    await render(sampleModel(), () => {});
    await act(async () => button(LABELS.toggle).click());
    expect(input(LABELS.query).type).toBe(TEXT_INPUT_TYPE_WHERE_SHORTCUTS_ARE_OFF);
    expect(input(LABELS.replacement).type).toBe(TEXT_INPUT_TYPE_WHERE_SHORTCUTS_ARE_OFF);
  });

  it('検索する文字が空のうちは、3つのボタンを押せない', async () => {
    await render(sampleModel(), () => {});
    await act(async () => button(LABELS.toggle).click());
    for (const label of [LABELS.next, LABELS.replace, LABELS.replaceAll]) expect(button(label).disabled).toBe(true);
    await type(LABELS.query, 'x');
    for (const label of [LABELS.next, LABELS.replace, LABELS.replaceAll]) expect(button(label).disabled).toBe(false);
  });

  it('ボタンと Enter で、入れた文字を付けた Msg を送る', async () => {
    const dispatch = vi.fn();
    await render(sampleModel(), dispatch);
    await act(async () => button(LABELS.toggle).click());
    await type(LABELS.query, 'data');
    await type(LABELS.replacement, '<x>');
    await act(async () => button(LABELS.next).click());
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'search/NextRequested', query: 'data' });
    await act(async () => button(LABELS.replace).click());
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'search/Replaced', query: 'data', replacement: '<x>' });
    await act(async () => button(LABELS.replaceAll).click());
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'search/AllReplaced', query: 'data', replacement: '<x>' });
    await press(input(LABELS.query), 'Enter');
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'search/NextRequested', query: 'data' });
    await press(input(LABELS.replacement), 'Enter');
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'search/Replaced', query: 'data', replacement: '<x>' });
  });

  it('件数・何件目か・見つからない・置き換えた件数を出す', async () => {
    let model = sampleModel();
    const dispatch = (msg: Msg) => {
      model = update(model, msg);
      void render(model, dispatch);
    };
    await render(model, dispatch);
    await act(async () => button(LABELS.toggle).click());
    await type(LABELS.query, 'data');
    expect(status()).toBe('4 件');
    await act(async () => button(LABELS.next).click());
    expect(status()).toBe('1 / 4');
    await type(LABELS.query, 'zebra');
    expect(status()).toBe('見つかりません');
    await type(LABELS.query, 'data');
    await type(LABELS.replacement, 'DATA');
    await act(async () => button(LABELS.replaceAll).click());
    expect(status()).toBe('4 件を置き換えました');
  });

  it('Esc で閉じても、土台のキー操作（選択を外す）に届かず、開閉のボタンに戻る', async () => {
    const reachedApp = vi.fn();
    window.addEventListener('keydown', reachedApp);
    try {
      await render(sampleModel(), () => {});
      await act(async () => button(LABELS.toggle).click());
      await type(LABELS.query, 'data');
      button(LABELS.next).focus();
      await press(button(LABELS.next), 'Escape');
      expect(container.querySelectorAll('input')).toHaveLength(0);
      expect(reachedApp).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(button(LABELS.toggle));
    } finally {
      window.removeEventListener('keydown', reachedApp);
    }
  });

  it('閉じて開き直しても、入れた文字は残る', async () => {
    await render(sampleModel(), () => {});
    await act(async () => button(LABELS.toggle).click());
    await type(LABELS.query, 'data');
    await act(async () => button(LABELS.toggle).click());
    await act(async () => button(LABELS.toggle).click());
    expect(input(LABELS.query).value).toBe('data');
  });

  it('閉じている間は、検索する文字が残っていても Deck が変わるたびに数え直さない（ドラッグを重くしない）', async () => {
    const m0 = sampleModel();
    await render(m0, () => {});
    await act(async () => button(LABELS.toggle).click());
    await type(LABELS.query, 'data');
    await act(async () => button(LABELS.toggle).click());
    vi.mocked(searchStatusOf).mockClear();
    const moved = update(m0, { type: 'SlideAdded', after: 0, layout: 'blank' });
    expect(moved.deck).not.toBe(m0.deck);
    await render(moved, () => {});
    expect(searchStatusOf).not.toHaveBeenCalled();
    await act(async () => button(LABELS.toggle).click());
    expect(searchStatusOf).toHaveBeenCalled();
    expect(status()).toBe('4 件');
  });
});